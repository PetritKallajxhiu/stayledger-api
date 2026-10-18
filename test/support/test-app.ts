import type { NestExpressApplication } from '@nestjs/platform-express';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { XSRF_COOKIE, XSRF_HEADER } from '@stayledger/contracts';
import type { Connection } from 'mongoose';
import request, { type Response } from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/bootstrap/configure-app.js';
import { Clock } from '../../src/common/time/clock.js';
import { MailService, type MailMessage } from '../../src/mail/mail.service.js';

/** Captures outgoing email so tests can follow verification and invitation links. */
export class Mailbox {
  readonly messages: MailMessage[] = [];

  send(message: MailMessage): Promise<void> {
    this.messages.push(message);
    return Promise.resolve();
  }

  /** Last message to `to`, optionally filtered by subject. */
  last(to: string, subjectIncludes?: string): MailMessage {
    const found = [...this.messages]
      .reverse()
      .find((m) => m.to === to && (!subjectIncludes || m.subject.includes(subjectIncludes)));
    if (!found)
      throw new Error(`No email to ${to}${subjectIncludes ? ` about "${subjectIncludes}"` : ''}`);
    return found;
  }

  /** Extracts a `token` query parameter or the last path segment of the first app link in the email. */
  token(to: string, subjectIncludes?: string): string {
    const text = this.last(to, subjectIncludes).text;
    const url = text.match(/https?:\/\/\S+/)?.[0];
    if (!url) throw new Error('No link found in email');
    const parsed = new URL(url);
    return (
      parsed.searchParams.get('token') ?? decodeURIComponent(parsed.pathname.split('/').pop() ?? '')
    );
  }

  clear(): void {
    this.messages.length = 0;
  }
}

/** Controllable clock for time-dependent behaviour. */
export class TestClock extends Clock {
  private offsetMs = 0;
  private fixed: Date | null = null;

  override now(): Date {
    return this.fixed ? new Date(this.fixed) : new Date(Date.now() + this.offsetMs);
  }

  set(date: Date | string): void {
    this.fixed = new Date(date);
  }

  advance(ms: number): void {
    if (this.fixed) this.fixed = new Date(this.fixed.getTime() + ms);
    else this.offsetMs += ms;
  }
}

/**
 * HTTP client that behaves like a browser tab: it keeps cookies and echoes the
 * XSRF cookie on state-changing requests, exactly as Angular's HttpClient does.
 */
export class TestClient {
  private readonly cookies = new Map<string, string>();

  constructor(private readonly server: App) {}

  get(path: string) {
    return this.send('get', path);
  }

  post(path: string, body?: object) {
    return this.send('post', path, body);
  }

  patch(path: string, body?: object) {
    return this.send('patch', path, body);
  }

  put(path: string, body?: object) {
    return this.send('put', path, body);
  }

  delete(path: string) {
    return this.send('delete', path);
  }

  cookie(name: string): string | undefined {
    return this.cookies.get(name);
  }

  /** Plants a cookie, e.g. to replay a stolen session token. */
  setCookie(name: string, value: string): this {
    this.cookies.set(name, value);
    return this;
  }

  /** Simulates a client without the CSRF header (e.g. a cross-site form post). */
  async postWithoutCsrf(path: string, body?: object): Promise<Response> {
    await this.ensureXsrf();
    const response = await request(this.server)
      .post(`/api/v1${path}`)
      .set('Cookie', this.cookieHeader())
      .send(body ?? {});
    this.store(response);
    return response;
  }

  private async send(
    method: 'get' | 'post' | 'patch' | 'put' | 'delete',
    path: string,
    body?: object,
  ): Promise<Response> {
    if (method !== 'get') await this.ensureXsrf();
    let req = request(this.server)[method](`/api/v1${path}`).set('Cookie', this.cookieHeader());
    const xsrf = this.cookies.get(XSRF_COOKIE);
    if (method !== 'get' && xsrf) req = req.set(XSRF_HEADER, xsrf);
    const response = body !== undefined ? await req.send(body) : await req;
    this.store(response);
    return response;
  }

  private async ensureXsrf(): Promise<void> {
    if (this.cookies.has(XSRF_COOKIE)) return;
    this.store(await request(this.server).get('/api/v1/health').set('Cookie', this.cookieHeader()));
  }

  private cookieHeader(): string {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  private store(response: Response): void {
    const header = response.headers['set-cookie'] as string[] | string | undefined;
    for (const cookie of Array.isArray(header) ? header : header ? [header] : []) {
      const [pair, ...attributes] = cookie.split(';');
      const index = pair!.indexOf('=');
      const name = pair!.slice(0, index).trim();
      const value = pair!.slice(index + 1).trim();
      const expired = attributes.some(
        (a) => /expires=thu, 01 jan 1970/i.test(a.trim()) || /max-age=0/i.test(a.trim()),
      );
      if (expired || value === '') this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
}

export interface TestApp {
  app: NestExpressApplication;
  mailbox: Mailbox;
  clock: TestClock;
  connection: Connection;
  client(): TestClient;
  close(): Promise<void>;
}

/** Boots the real application (production HTTP pipeline) against the test database. */
export async function createTestApp(
  customize?: (builder: TestingModuleBuilder) => TestingModuleBuilder,
): Promise<TestApp> {
  const mailbox = new Mailbox();
  const clock = new TestClock();
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MailService)
    .useValue(mailbox)
    .overrideProvider(Clock)
    .useValue(clock);
  if (customize) builder = customize(builder);
  const moduleRef = await builder.compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({ bufferLogs: true });
  configureApp(app);
  await app.init();
  const connection = app.get<Connection>(getConnectionToken());
  await Promise.all(Object.values(connection.models).map((model) => model.init()));

  return {
    app,
    mailbox,
    clock,
    connection,
    client: () => new TestClient(app.getHttpServer()),
    close: async () => {
      await connection.dropDatabase();
      await app.close();
    },
  };
}
