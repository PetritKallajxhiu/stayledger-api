/**
 * Applies the indexes declared in the schemas: `pnpm db:sync-indexes` (builds,
 * then runs dist/scripts/sync-indexes.js), or `node dist/scripts/sync-indexes.js`
 * in the production image before the API starts (see docker-compose.yml).
 *
 * Production does not auto-create indexes (`autoIndex` is off), so every index
 * change ships through this script: for each model of the default connection
 * it creates the indexes the schema declares and drops those it no longer
 * declares (see `syncAllIndexes`). Logs the changes per collection and exits
 * non-zero on failure.
 */

// Never poll calendar feeds or run background sweeps from this one-off process.
// Set before the app module is loaded.
process.env['SYNC_SCHEDULER_ENABLED'] = 'false';

const { Logger } = await import('@nestjs/common');
const { NestFactory } = await import('@nestjs/core');
const { getConnectionToken } = await import('@nestjs/mongoose');
const { AppModule } = await import('../app.module.js');
const { syncAllIndexes } = await import('../database/index-sync.js');

type Connection = import('mongoose').Connection;

const logger = new Logger('SyncIndexes');

function describe(error: unknown): string {
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}

let app: Awaited<ReturnType<typeof NestFactory.createApplicationContext>>;
try {
  app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'error', 'warn'],
    // Fail with an exit code instead of aborting the process.
    abortOnError: false,
  });
} catch (error) {
  logger.error(`Could not start the application: ${describe(error)}`);
  process.exit(1);
}

try {
  const changes = await syncAllIndexes(app.get<Connection>(getConnectionToken()));
  for (const { collection, created, dropped } of changes) {
    logger.log(
      created.length || dropped.length
        ? `${collection}: created [${created.join(', ')}], dropped [${dropped.join(', ')}]`
        : `${collection}: up to date`,
    );
  }
  const total = (key: 'created' | 'dropped') =>
    changes.reduce((sum, change) => sum + change[key].length, 0);
  logger.log(
    `Indexes in sync for ${changes.length} collections (${total('created')} created, ${total('dropped')} dropped)`,
  );
} catch (error) {
  logger.error(`Index sync failed: ${describe(error)}`);
  process.exitCode = 1;
} finally {
  await app.close();
}
