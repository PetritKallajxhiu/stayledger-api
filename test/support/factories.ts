import type { AuthSession, Organization, Role } from '@stayledger/contracts';
import type { TestApp, TestClient } from './test-app.js';

export const PASSWORD = 'correct horse battery staple';

let counter = 0;
export function uniqueEmail(prefix = 'user'): string {
  counter += 1;
  return `${prefix}.${counter}.${Date.now().toString(36)}@example.com`;
}

export interface SignedInUser {
  client: TestClient;
  email: string;
  session: AuthSession;
}

/** Signs up, confirms the address with the emailed link and the password, and returns a signed-in client. */
export async function signUpVerified(
  testApp: TestApp,
  options: { email?: string; name?: string } = {},
): Promise<SignedInUser> {
  const client = testApp.client();
  const email = options.email ?? uniqueEmail();
  const signUp = await client.post('/auth/sign-up', {
    name: options.name ?? 'Test Host',
    email,
    password: PASSWORD,
  });
  if (signUp.status !== 202)
    throw new Error(`sign-up failed: ${signUp.status} ${JSON.stringify(signUp.body)}`);
  const token = testApp.mailbox.token(email, 'Confirm your email');
  const verified = await client.post('/auth/verify-email', { token, password: PASSWORD });
  if (verified.status !== 200)
    throw new Error(`verify failed: ${verified.status} ${JSON.stringify(verified.body)}`);
  return { client, email, session: verified.body as AuthSession };
}

export async function createOrganization(
  client: TestClient,
  name = 'Canal Stays',
): Promise<Organization> {
  const response = await client.post('/orgs', {
    name,
    timezone: 'Europe/Amsterdam',
    country: 'NL',
  });
  if (response.status !== 201)
    throw new Error(`create org failed: ${response.status} ${JSON.stringify(response.body)}`);
  return response.body as Organization;
}

/** Invites `email` into the organization with `role` and accepts as that user. */
export async function addMember(
  testApp: TestApp,
  owner: TestClient,
  organizationId: string,
  role: Role,
): Promise<SignedInUser> {
  const member = await signUpVerified(testApp, { name: `A ${role}` });
  const invite = await owner.post(`/orgs/${organizationId}/invitations`, {
    email: member.email,
    role,
  });
  if (invite.status !== 201)
    throw new Error(`invite failed: ${invite.status} ${JSON.stringify(invite.body)}`);
  const token = testApp.mailbox.token(member.email, 'invited you');
  const accepted = await member.client.post('/invitations/accept', { token });
  if (accepted.status !== 200)
    throw new Error(`accept failed: ${accepted.status} ${JSON.stringify(accepted.body)}`);
  return member;
}
