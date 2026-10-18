import { MongoMemoryReplSet } from 'mongodb-memory-server';

let replSet: MongoMemoryReplSet | undefined;

/**
 * Starts one MongoDB replica set for the whole run (transactions and change
 * streams behave like production). Set MONGODB_TEST_URI to use an existing
 * server instead, e.g. in CI with a service container.
 */
export async function setup(): Promise<void> {
  if (process.env['MONGODB_TEST_URI']) return;
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  process.env['MONGODB_TEST_URI'] = replSet.getUri();
}

export async function teardown(): Promise<void> {
  await replSet?.stop();
}
