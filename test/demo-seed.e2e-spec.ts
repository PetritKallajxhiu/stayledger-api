import type { AuthSession, Organization } from '@stayledger/contracts';
import { seedWorkspace } from '../src/scripts/seed-workspace.js';
import { uniqueEmail } from './support/factories.js';
import { createTestApp, type TestApp } from './support/test-app.js';

describe('Seed script', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
    t.clock.set('2026-10-18T09:00:00Z');
  });

  afterAll(async () => {
    await t.close();
  });

  it('creates a verified owner with a demo workspace, then reuses everything', async () => {
    const email = uniqueEmail('seed');
    const first = await seedWorkspace(t.app, { email, password: null });
    expect(first).toMatchObject({ email, userCreated: true, organizationCreated: true });
    expect(first.generatedPassword).toMatch(/^[a-z2-9]{5}(-[a-z2-9]{5}){4}$/);
    expect(first.demo).toMatchObject({ properties: 4, connections: 10 });

    const client = t.client();
    const signedIn = await client.post('/auth/sign-in', {
      email,
      password: first.generatedPassword,
    });
    expect(signedIn.status).toBe(200);
    const session = signedIn.body as AuthSession;
    expect(session.memberships).toEqual([
      expect.objectContaining({
        organizationId: first.organizationId,
        organizationName: 'Demo Rentals',
        role: 'owner',
      }),
    ]);
    const organization = (await client.get(`/orgs/${first.organizationId}`)).body as Organization;
    expect(organization).toMatchObject({
      timezone: 'Europe/London',
      country: 'GB',
      hasDemoData: true,
    });

    const second = await seedWorkspace(t.app, { email, password: 'ignored for existing users' });
    expect(second).toEqual({
      email,
      userCreated: false,
      generatedPassword: null,
      organizationId: first.organizationId,
      organizationCreated: false,
      demo: null,
    });
    expect((await client.get('/auth/session')).body.memberships).toHaveLength(1);
  });

  it('uses a provided password and rejects weak ones', async () => {
    const email = uniqueEmail('seedpw');
    await expect(seedWorkspace(t.app, { email, password: 'short' })).rejects.toThrow(
      /SEED_USER_PASSWORD is not acceptable\. Use 12 to 128 characters\./,
    );

    const result = await seedWorkspace(t.app, { email, password: 'a long local passphrase' });
    expect(result.generatedPassword).toBeNull();
    const signedIn = await t
      .client()
      .post('/auth/sign-in', { email, password: 'a long local passphrase' });
    expect(signedIn.status).toBe(200);
  });
});
