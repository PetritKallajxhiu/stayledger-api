import type { INestApplicationContext } from '@nestjs/common';
import {
  type DemoDataResult,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '@stayledger/contracts';
import { randomInt } from 'node:crypto';
import { PasswordService } from '../auth/password.service.js';
import type { AuthContext } from '../common/http/request-context.js';
import { Clock } from '../common/time/clock.js';
import { DemoService } from '../demo/demo.service.js';
import { OrganizationsService } from '../organizations/organizations.service.js';
import { MembershipDirectory } from '../tenancy/membership-directory.js';
import { TenantResolver } from '../tenancy/tenant-resolver.js';
import type { UserRecord } from '../users/user.schema.js';
import { normalizeEmail, toAuthenticatedUser, UsersService } from '../users/users.service.js';

export const SEED_ORGANIZATION = {
  name: 'Demo Rentals',
  timezone: 'Europe/London',
  country: 'GB',
} as const;
export const DEFAULT_SEED_EMAIL = 'demo@stayledger.local';
const SEED_USER_NAME = 'Demo Host';

export interface SeedOptions {
  email: string;
  /** `null` generates a random passphrase for a new account. */
  password: string | null;
}

export interface SeedResult {
  email: string;
  userCreated: boolean;
  /** Set only when this run generated the password; it is not stored in plain text anywhere. */
  generatedPassword: string | null;
  organizationId: string;
  organizationCreated: boolean;
  /** `null` when the workspace already had demo data. */
  demo: DemoDataResult | null;
}

/** A problem with the seed's input or state, reported to the operator without a stack trace. */
export class SeedError extends Error {}

const PASSPHRASE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Five groups of five characters (about 124 bits), e.g. `k7mpq-x2hta-…`. */
export function generatePassphrase(): string {
  return Array.from({ length: 5 }, () =>
    Array.from(
      { length: 5 },
      () => PASSPHRASE_ALPHABET[randomInt(PASSPHRASE_ALPHABET.length)],
    ).join(''),
  ).join('-');
}

/**
 * Creates (or finds) a verified local user, the "Demo Rentals" workspace they
 * own, and its demo data. Safe to run repeatedly: existing records are reused
 * and an existing account's password is never changed.
 */
export async function seedWorkspace(
  app: INestApplicationContext,
  options: SeedOptions,
): Promise<SeedResult> {
  const users = app.get(UsersService, { strict: false });
  const email = normalizeEmail(options.email);

  const existing = await users.findByEmail(email);
  let generatedPassword: string | null = null;
  let user: UserRecord;
  if (existing) {
    user = existing;
  } else {
    const password = options.password ?? generatePassphrase();
    if (options.password === null) generatedPassword = password;
    user = await createUser(app, email, password);
  }
  await users.markEmailVerified(user._id.toHexString(), app.get(Clock, { strict: false }).now());

  const { organizationId, created } = await findOrCreateOrganization(app, user);
  const tenant = await app
    .get(TenantResolver, { strict: false })
    .resolve(seedAuth(user), organizationId);
  if (!tenant) throw new SeedError(`The seed user is not a member of workspace ${organizationId}.`);

  const organization = await app
    .get(OrganizationsService, { strict: false })
    .load(tenant.organizationObjectId);
  const demo = organization.hasDemoData
    ? null
    : await app.get(DemoService, { strict: false }).load(tenant);

  return {
    email,
    userCreated: !existing,
    generatedPassword,
    organizationId,
    organizationCreated: created,
    demo,
  };
}

async function createUser(
  app: INestApplicationContext,
  email: string,
  password: string,
): Promise<UserRecord> {
  const passwords = app.get(PasswordService, { strict: false });
  const weakness =
    password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH
      ? `Use ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters.`
      : passwords.weakness(password, { email, name: SEED_USER_NAME });
  if (weakness) throw new SeedError(`SEED_USER_PASSWORD is not acceptable. ${weakness}`);
  return app.get(UsersService, { strict: false }).create({
    email,
    name: SEED_USER_NAME,
    passwordHash: await passwords.hash(password),
  });
}

/** The seed acts as the user without a browser session; services only read the user. */
function seedAuth(user: UserRecord): AuthContext {
  return { user: toAuthenticatedUser(user), sessionId: 'seed-script' };
}

async function findOrCreateOrganization(
  app: INestApplicationContext,
  user: UserRecord,
): Promise<{ organizationId: string; created: boolean }> {
  const memberships = await app
    .get(MembershipDirectory, { strict: false })
    .listForUser(user._id.toHexString());
  const existing = memberships.find(
    (membership) =>
      membership.organizationName === SEED_ORGANIZATION.name && membership.role === 'owner',
  );
  if (existing) return { organizationId: existing.organizationId, created: false };
  const organization = await app
    .get(OrganizationsService, { strict: false })
    .create(seedAuth(user), { ...SEED_ORGANIZATION });
  return { organizationId: organization.id, created: true };
}
