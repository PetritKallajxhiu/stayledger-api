/**
 * Local development seed: `pnpm seed` (builds, then runs dist/scripts/seed.js).
 *
 * Creates a verified user, a "Demo Rentals" workspace owned by them and the
 * demo data. Environment:
 * - SEED_USER_EMAIL (default demo@stayledger.local)
 * - SEED_USER_PASSWORD (default: a random passphrase, printed once)
 *
 * Refuses to run when NODE_ENV is production.
 */

function refuseInProduction(): never {
  console.error(
    'Refusing to seed: NODE_ENV is "production". The seed creates a known account and demo data for local development only.',
  );
  process.exit(1);
}

// Read .env like the API does, so SEED_USER_* and NODE_ENV set there apply.
// Variables already set in the environment win; a missing file is fine.
try {
  process.loadEnvFile('.env');
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

if (process.env['NODE_ENV'] === 'production') refuseInProduction();
// Seeding must never start polling calendar feeds. Set before the app module is loaded.
process.env['SYNC_SCHEDULER_ENABLED'] = 'false';

const { NestFactory } = await import('@nestjs/core');
const { AppModule } = await import('../app.module.js');
const { AppConfig } = await import('../config/app-config.js');
const { DEFAULT_SEED_EMAIL, SEED_ORGANIZATION, SeedError, seedWorkspace } =
  await import('./seed-workspace.js');

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
try {
  const config = app.get(AppConfig);
  // NODE_ENV may also come from a .env file, which is only read during boot.
  if (config.isProduction) refuseInProduction();

  const envPassword = process.env['SEED_USER_PASSWORD'] || null;
  const result = await seedWorkspace(app, {
    email: process.env['SEED_USER_EMAIL'] || DEFAULT_SEED_EMAIL,
    password: envPassword,
  });

  const password = result.generatedPassword
    ? `${result.generatedPassword}\n    (generated for this local development account and shown only once; it is stored only as a hash)`
    : result.userCreated
      ? 'the value of SEED_USER_PASSWORD'
      : 'unchanged: the account already existed';
  const demo = result.demo
    ? `${result.demo.properties} properties, ${result.demo.connections} calendar connections and ${result.demo.reservations} reservations loaded`
    : 'already loaded';
  console.log(
    [
      '',
      'Stayledger seed (local development only)',
      `  Workspace: ${SEED_ORGANIZATION.name} (${result.organizationCreated ? 'created' : 'existing'}, id ${result.organizationId})`,
      `  Demo data: ${demo}`,
      '',
      `Sign in at ${config.get('APP_URL')}`,
      `  Email:    ${result.email}`,
      `  Password: ${password}`,
      '',
    ].join('\n'),
  );
} catch (error) {
  if (!(error instanceof SeedError)) throw error;
  console.error(`Seed failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await app.close();
}
