import { ConfigService } from '@nestjs/config';
import { SESSION_COOKIE, XSRF_COOKIE } from '@stayledger/contracts';
import type { Response } from 'supertest';
import { AuthTokensService } from '../src/auth/auth-tokens.service.js';
import { SignInAttemptsService } from '../src/auth/sign-in-attempts.service.js';
import { AppConfig } from '../src/config/app-config.js';
import type { Env } from '../src/config/env.js';
import { UsersService } from '../src/users/users.service.js';
import { createOrganization, PASSWORD, signUpVerified, uniqueEmail } from './support/factories.js';
import { createTestApp, type TestApp } from './support/test-app.js';

/** `{ "401 invalid_credentials": 5, ... }`, to show what a burst of requests got. */
function tally(responses: Response[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const response of responses) {
    const key = `${response.status} ${response.body.code}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/** Sends `count` wrong passwords for `email` at once. */
function guessAtOnce(t: TestApp, email: string, count: number): Promise<Response[]> {
  return Promise.all(
    Array.from({ length: count }, (_, i) =>
      t.client().post('/auth/sign-in', { email, password: `wrong guess number ${i}` }),
    ),
  );
}

describe('Authentication', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  it('signs up, requires email verification, then signs in', async () => {
    const client = t.client();
    const email = uniqueEmail('signup');

    const signUp = await client.post('/auth/sign-up', {
      name: 'Ana Host',
      email,
      password: PASSWORD,
    });
    expect(signUp.status).toBe(202);
    expect(client.cookie(SESSION_COOKIE)).toBeUndefined();

    const blocked = await client.post('/auth/sign-in', { email, password: PASSWORD });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('email_not_verified');

    const token = t.mailbox.token(email, 'Confirm your email');
    const verified = await client.post('/auth/verify-email', { token, password: PASSWORD });
    expect(verified.status).toBe(200);
    expect(verified.body.user).toMatchObject({ email, name: 'Ana Host', emailVerified: true });
    expect(client.cookie(SESSION_COOKIE)).toBeDefined();

    const session = await client.get('/auth/session');
    expect(session.status).toBe(200);
    expect(session.body.memberships).toEqual([]);

    // Verification links are single-use.
    const reused = await t.client().post('/auth/verify-email', { token, password: PASSWORD });
    expect(reused.status).toBe(400);
    expect(reused.body.code).toBe('token_invalid');
  });

  it('confirms an address only with the password chosen at sign-up', async () => {
    const client = t.client();
    const email = uniqueEmail('confirm');
    await client.post('/auth/sign-up', { name: 'Ana Host', email, password: PASSWORD });
    const token = t.mailbox.token(email, 'Confirm your email');

    expect((await client.post('/auth/verify-email', { token })).status).toBe(422);
    const wrong = await client.post('/auth/verify-email', {
      token,
      password: 'not what I signed up with',
    });
    expect(wrong.status).toBe(422);
    expect(wrong.body).toMatchObject({
      code: 'validation_failed',
      errors: [
        {
          field: 'password',
          message:
            'That is not the password you chose when you signed up. If you do not remember it, reset your password instead.',
        },
      ],
    });
    expect(client.cookie(SESSION_COOKIE)).toBeUndefined();
    expect((await client.post('/auth/sign-in', { email, password: PASSWORD })).body.code).toBe(
      'email_not_verified',
    );

    // A wrong password does not use up the link.
    const verified = await client.post('/auth/verify-email', { token, password: PASSWORD });
    expect(verified.status).toBe(200);
    expect(verified.body.user).toMatchObject({ email, emailVerified: true });
  });

  it('uses a link once, even when two requests bring the right password at once', async () => {
    const email = uniqueEmail('twice');
    await t.client().post('/auth/sign-up', { name: 'Ana Host', email, password: PASSWORD });
    const token = t.mailbox.token(email, 'Confirm your email');
    const [first, second] = [t.client(), t.client()];

    const responses = await Promise.all(
      [first, second].map((client) =>
        client.post('/auth/verify-email', { token, password: PASSWORD }),
      ),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([200, 400]);
    expect(responses.find((response) => response.status === 400)?.body.code).toBe('token_invalid');
    expect([first, second].filter((client) => client.cookie(SESSION_COOKIE))).toHaveLength(1);
  });

  it('counts wrong sign-up passwords towards the lock', async () => {
    const email = uniqueEmail('guessed');
    await t.client().post('/auth/sign-up', { name: 'Ana Host', email, password: PASSWORD });
    const token = t.mailbox.token(email, 'Confirm your email');
    const confirm = (password: string) =>
      t.client().post('/auth/verify-email', { token, password });

    for (let i = 0; i < 5; i++) expect((await confirm(`guess number ${i} wrong`)).status).toBe(422);
    const locked = await confirm(PASSWORD);
    expect(locked.status).toBe(429);
    expect(locked.body.code).toBe('account_locked');

    t.clock.advance(16 * 60_000);
    const later = await confirm(PASSWORD);
    t.clock.advance(-16 * 60_000);
    expect(later.status).toBe(200);
  });

  it('lets only the latest sign-up of an unverified address set its password', async () => {
    const email = uniqueEmail('owner');
    // Someone without access to the inbox registers the address first.
    const squatter = await t.client().post('/auth/sign-up', {
      name: 'Squatter',
      email,
      password: 'squatter chosen passphrase',
    });
    expect(squatter.status).toBe(202);
    const squatterToken = t.mailbox.token(email, 'Confirm your email');

    const owner = t.client();
    expect(
      (await owner.post('/auth/sign-up', { name: 'Real Owner', email, password: PASSWORD })).status,
    ).toBe(202);
    // The earlier link stops working; the owner's own link confirms the owner's details.
    const stale = await t
      .client()
      .post('/auth/verify-email', { token: squatterToken, password: 'squatter chosen passphrase' });
    expect(stale.status).toBe(400);
    const verified = await owner.post('/auth/verify-email', {
      token: t.mailbox.token(email, 'Confirm your email'),
      password: PASSWORD,
    });
    expect(verified.status).toBe(200);
    expect(verified.body.user).toMatchObject({ email, name: 'Real Owner' });
    const org = await createOrganization(owner, 'Owner Rentals');

    const intruder = t.client();
    const signIn = await intruder.post('/auth/sign-in', {
      email,
      password: 'squatter chosen passphrase',
    });
    expect(signIn.status).toBe(401);
    expect((await intruder.get(`/orgs/${org.id}`)).status).toBe(401);
    expect((await t.client().post('/auth/sign-in', { email, password: PASSWORD })).status).toBe(
      200,
    );
  });

  it('does not let a later sign-up of the address take over the owner’s account', async () => {
    const email = uniqueEmail('victim');
    const victim = t.client();
    await victim.post('/auth/sign-up', { name: 'Real Owner', email, password: PASSWORD });
    // Someone without access to the inbox signs up for the same address afterwards, which
    // replaces the password and sends a new link to the owner's inbox.
    const attackerPassword = 'attacker chosen passphrase';
    await t.client().post('/auth/sign-up', { name: 'Intruder', email, password: attackerPassword });

    // Neither that link nor a resent one confirms the address without the attacker's password.
    const confirm = (password: string) =>
      victim.post('/auth/verify-email', {
        token: t.mailbox.token(email, 'Confirm your email'),
        password,
      });
    expect((await confirm(PASSWORD)).status).toBe(422);
    expect((await victim.post('/auth/resend-verification', { email })).status).toBe(202);
    const resent = await confirm(PASSWORD);
    expect(resent.status).toBe(422);
    expect(resent.body.errors[0].field).toBe('password');
    expect(
      (await t.client().post('/auth/sign-in', { email, password: attackerPassword })).body.code,
    ).toBe('email_not_verified');

    // Resetting the password proves the inbox and replaces the attacker's password.
    await victim.post('/auth/forgot-password', { email });
    const newPassword = 'owner picked a new passphrase';
    const reset = await victim.post('/auth/reset-password', {
      token: t.mailbox.token(email, 'Reset your'),
      password: newPassword,
    });
    expect(reset.status).toBe(204);
    expect(
      (await t.client().post('/auth/sign-in', { email, password: attackerPassword })).status,
    ).toBe(401);
    expect((await t.client().post('/auth/sign-in', { email, password: newPassword })).status).toBe(
      200,
    );
    // The reset confirmed the address with the new password, so pending links stop working.
    for (const password of [attackerPassword, newPassword]) {
      const pending = await confirm(password);
      expect(pending.status).toBe(400);
      expect(pending.body.code).toBe('token_invalid');
    }
  });

  it('keeps the reset password when sign-ups for the address arrive at the same time', async () => {
    const strangerPassword = 'stranger chosen passphrase';
    const signUpAsStranger = (email: string, delayMs: number) =>
      new Promise((resolve) => setTimeout(resolve, delayMs)).then(() =>
        t.client().post('/auth/sign-up', { name: 'Stranger', email, password: strangerPassword }),
      );

    for (let round = 0; round < 5; round++) {
      // Someone else registered the address first, so the owner resets the password.
      const email = uniqueEmail('reset-race');
      await signUpAsStranger(email, 0);
      await t.client().post('/auth/forgot-password', { email });
      const token = t.mailbox.token(email, 'Reset your');
      const newPassword = `owner passphrase for round ${round}`;

      const [reset] = await Promise.all([
        t.client().post('/auth/reset-password', { token, password: newPassword }),
        ...Array.from({ length: 8 }, (_, i) => signUpAsStranger(email, i * 4)),
      ]);
      expect(reset.status).toBe(204);
      expect(
        (await t.client().post('/auth/sign-in', { email, password: newPassword })).status,
      ).toBe(200);
      expect(
        (await t.client().post('/auth/sign-in', { email, password: strangerPassword })).status,
      ).toBe(401);
    }
  });

  it('confirms the password it checked when an older link carries no sign-up', async () => {
    const email = uniqueEmail('old-link');
    await t.client().post('/auth/sign-up', { name: 'Real Owner', email, password: PASSWORD });
    const users = t.app.get(UsersService);
    const user = await users.findByEmail(email);
    // Links emailed before links carried their sign-up have none stored.
    const token = await t.app.get(AuthTokensService).issue(user!._id.toHexString(), 'verify_email');

    // A sign-up for the address lands while the owner's confirmation is being written.
    const markEmailVerified = users.markEmailVerified.bind(users);
    const spy = vi.spyOn(users, 'markEmailVerified').mockImplementationOnce(async (...args) => {
      await t
        .client()
        .post('/auth/sign-up', { name: 'Intruder', email, password: 'intruder chosen passphrase' });
      return markEmailVerified(...args);
    });
    try {
      const verified = await t.client().post('/auth/verify-email', { token, password: PASSWORD });
      expect(verified.status).toBe(200);
      expect(verified.body.user).toMatchObject({ email, name: 'Real Owner', emailVerified: true });
    } finally {
      spy.mockRestore();
    }
    expect(
      (await t.client().post('/auth/sign-in', { email, password: 'intruder chosen passphrase' }))
        .status,
    ).toBe(401);
    expect((await t.client().post('/auth/sign-in', { email, password: PASSWORD })).status).toBe(
      200,
    );
  });

  it('does not reveal whether an email is registered', async () => {
    const { email } = await signUpVerified(t);
    const again = await t
      .client()
      .post('/auth/sign-up', { name: 'Someone', email, password: 'another strong passphrase' });
    expect(again.status).toBe(202);
    expect(t.mailbox.last(email).subject).toContain('already have');

    const unknown = await t
      .client()
      .post('/auth/sign-in', { email: uniqueEmail('nobody'), password: PASSWORD });
    const wrong = await t
      .client()
      .post('/auth/sign-in', { email, password: 'wrong password entirely' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.code).toBe('invalid_credentials');
    expect(wrong.body.detail).toBe(unknown.body.detail);

    const forgotUnknown = await t
      .client()
      .post('/auth/forgot-password', { email: uniqueEmail('ghost') });
    const forgotKnown = await t.client().post('/auth/forgot-password', { email });
    expect(forgotUnknown.status).toBe(202);
    expect(forgotKnown.body).toEqual(forgotUnknown.body);
  });

  it('rejects weak and malformed input with field errors', async () => {
    const short = await t
      .client()
      .post('/auth/sign-up', { name: 'X', email: 'not-an-email', password: 'short' });
    expect(short.status).toBe(422);
    expect(short.body.code).toBe('validation_failed');
    const fields = (short.body.errors as { field: string }[]).map((e) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['email', 'password']));

    const common = await t
      .client()
      .post('/auth/sign-up', { name: 'X', email: uniqueEmail(), password: 'password1234' });
    expect(common.status).toBe(422);
    expect(common.body.errors[0].field).toBe('password');

    const extra = await t.client().post('/auth/sign-up', {
      name: 'X',
      email: uniqueEmail(),
      password: PASSWORD,
      isPlatformAdmin: true,
    });
    expect(extra.status).toBe(422);
  });

  it('locks the account temporarily after repeated failures', async () => {
    const { email } = await signUpVerified(t);
    for (let i = 0; i < 5; i++) {
      expect(
        (await t.client().post('/auth/sign-in', { email, password: 'definitely not it' })).status,
      ).toBe(401);
    }
    const locked = await t.client().post('/auth/sign-in', { email, password: PASSWORD });
    expect(locked.status).toBe(429);
    expect(locked.body.code).toBe('account_locked');

    t.clock.advance(16 * 60_000);
    expect((await t.client().post('/auth/sign-in', { email, password: PASSWORD })).status).toBe(
      200,
    );
    t.clock.advance(-16 * 60_000);
  });

  describe('when the request holding the last attempt never finishes', () => {
    const wrong = (email: string) =>
      t.client().post('/auth/sign-in', { email, password: 'definitely not it' });
    const right = (email: string) =>
      t.client().post('/auth/sign-in', { email, password: PASSWORD });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('still lifts the lock after 15 minutes when that request failed', async () => {
      const { email } = await signUpVerified(t);
      for (let i = 0; i < 4; i++) expect((await wrong(email)).status).toBe(401);
      // The fifth check is reserved, then a database error ends the request.
      vi.spyOn(t.app.get(UsersService), 'findByEmail').mockRejectedValueOnce(
        new Error('connection reset'),
      );
      expect((await right(email)).status).toBe(500);
      expect((await right(email)).status).toBe(429);

      t.clock.advance(16 * 60_000);
      const later = await right(email);
      t.clock.advance(-16 * 60_000);
      expect(later.status).toBe(200);
    });

    it('still lifts the lock after 15 minutes when that request died', async () => {
      const { email } = await signUpVerified(t);
      for (let i = 0; i < 4; i++) expect((await wrong(email)).status).toBe(401);
      // A crash or deploy ends the request between reserving the check and its outcome.
      expect(await t.app.get(SignInAttemptsService).reserve(email)).toEqual({ locks: true });

      t.clock.advance(16 * 60_000);
      const later = await right(email);
      t.clock.advance(-16 * 60_000);
      expect(later.status).toBe(200);
    });
  });

  it('checks no more than 5 passwords in a burst of concurrent guesses', async () => {
    const { email } = await signUpVerified(t);
    const responses = await guessAtOnce(t, email, 30);
    expect(tally(responses)).toEqual({ '401 invalid_credentials': 5, '429 account_locked': 25 });

    // The correct password does not lift a lock the guesses earned.
    const correct = await t.client().post('/auth/sign-in', { email, password: PASSWORD });
    expect(correct.status).toBe(429);
  });

  it('locks unknown addresses like registered ones', async () => {
    const { email } = await signUpVerified(t);
    const unknown = uniqueEmail('nobody');
    let known: Response | undefined;
    let ghost: Response | undefined;
    for (let i = 0; i < 6; i++) {
      known = await t.client().post('/auth/sign-in', { email, password: 'wrong wrong wrong' });
      ghost = await t
        .client()
        .post('/auth/sign-in', { email: unknown, password: 'wrong wrong wrong' });
    }
    const lock = (r?: Response) => ({
      status: r?.status,
      code: r?.body.code,
      detail: r?.body.detail,
    });
    expect(lock(known)).toMatchObject({ status: 429, code: 'account_locked' });
    expect(lock(ghost)).toEqual(lock(known));
  });

  it('counts wrong current passwords towards the lock and ends that session', async () => {
    const { client, email } = await signUpVerified(t);
    const other = t.client();
    expect((await other.post('/auth/sign-in', { email, password: PASSWORD })).status).toBe(200);

    for (let i = 0; i < 5; i++) {
      const wrong = await client.post('/me/password', {
        currentPassword: `guess number ${i} wrong`,
        newPassword: 'attacker new passphrase',
      });
      expect(wrong.status).toBe(422);
    }
    // The guessing session is gone; the right password no longer gets through.
    const hit = await client.post('/me/password', {
      currentPassword: PASSWORD,
      newPassword: 'attacker new passphrase',
    });
    expect(hit.status).toBe(401);
    expect((await t.client().post('/auth/sign-in', { email, password: PASSWORD })).status).toBe(
      429,
    );
    // Other sessions are untouched, but cannot use the password check either.
    expect((await other.get('/auth/session')).status).toBe(200);
    const blocked = await other.post('/me/password', {
      currentPassword: PASSWORD,
      newPassword: 'attacker new passphrase',
    });
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('account_locked');
  });

  it('requires the CSRF header on state-changing requests', async () => {
    const { client } = await signUpVerified(t);
    expect(client.cookie(XSRF_COOKIE)).toBeDefined();
    const forged = await client.postWithoutCsrf('/orgs', {
      name: 'Forged',
      timezone: 'Europe/London',
      country: 'GB',
    });
    expect(forged.status).toBe(403);
    expect(forged.body.code).toBe('csrf_invalid');
  });

  it('signs out and invalidates the session server-side', async () => {
    const { client } = await signUpVerified(t);
    const stolenCookie = client.cookie(SESSION_COOKIE);
    expect((await client.post('/auth/sign-out')).status).toBe(204);
    expect((await client.get('/auth/session')).status).toBe(401);

    // Replaying the old cookie does not work either.
    const replay = t.client().setCookie(SESSION_COOKIE, stolenCookie!);
    expect((await replay.get('/auth/session')).status).toBe(401);
  });

  it('resets the password and revokes every session', async () => {
    const { client, email } = await signUpVerified(t);
    expect((await t.client().post('/auth/forgot-password', { email })).status).toBe(202);
    const token = t.mailbox.token(email, 'Reset your');

    const reset = await t
      .client()
      .post('/auth/reset-password', { token, password: 'a brand new passphrase' });
    expect(reset.status).toBe(204);
    expect((await client.get('/auth/session')).status).toBe(401);

    expect((await t.client().post('/auth/sign-in', { email, password: PASSWORD })).status).toBe(
      401,
    );
    expect(
      (await t.client().post('/auth/sign-in', { email, password: 'a brand new passphrase' }))
        .status,
    ).toBe(200);
    expect(
      (await t.client().post('/auth/reset-password', { token, password: 'yet another passphrase' }))
        .status,
    ).toBe(400);
  });

  it('changes the password and keeps only the current session', async () => {
    const { client, email } = await signUpVerified(t);
    const other = t.client();
    expect((await other.post('/auth/sign-in', { email, password: PASSWORD })).status).toBe(200);

    const wrong = await client.post('/me/password', {
      currentPassword: 'nope nope nope',
      newPassword: 'fresh passphrase here',
    });
    expect(wrong.status).toBe(422);
    expect(wrong.body.errors[0].field).toBe('currentPassword');

    expect(
      (
        await client.post('/me/password', {
          currentPassword: PASSWORD,
          newPassword: 'fresh passphrase here',
        })
      ).status,
    ).toBe(204);
    expect((await client.get('/auth/session')).status).toBe(200);
    expect((await other.get('/auth/session')).status).toBe(401);

    const sessions = await client.get('/me/sessions');
    expect(sessions.body).toHaveLength(1);
    expect(sessions.body[0].current).toBe(true);
  });

  it('returns 401 problem details for protected routes without a session', async () => {
    const response = await t.client().get('/orgs');
    expect(response.status).toBe(401);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body).toMatchObject({ status: 401, code: 'unauthenticated' });
  });
});

/** Production applies per-IP rate limits too; they must not change the per-address lock. */
class RateLimitedConfig extends AppConfig {
  override get<K extends keyof Env>(key: K): Env[K] {
    return (key === 'RATE_LIMIT_ENABLED' ? true : super.get(key)) as Env[K];
  }
}

describe('Authentication with rate limits enabled', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp((builder) =>
      builder.overrideProvider(AppConfig).useFactory({
        inject: [ConfigService],
        factory: (config: ConfigService<Env, true>) => new RateLimitedConfig(config),
      }),
    );
  });

  afterAll(async () => {
    await t.close();
  });

  it('checks no more than 5 passwords per lock window from one address', async () => {
    const { email } = await signUpVerified(t);
    const responses = await guessAtOnce(t, email, 20);
    expect(responses.filter((r) => r.status === 401).length, JSON.stringify(tally(responses))).toBe(
      5,
    );
  });
});
