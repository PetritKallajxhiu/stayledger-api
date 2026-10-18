import { syncAllIndexes } from '../src/database/index-sync.js';
import { createTestApp, type TestApp } from './support/test-app.js';

const FEED_DESTINATION_INDEX = 'organizationId_1_propertyId_1_destination_1';

/**
 * `pnpm db:sync-indexes` (src/scripts/sync-indexes.ts) applies index changes
 * in production, where Mongoose does not create indexes on boot.
 */
describe('Index sync', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  it('migrates indexes whose definition changed and leaves the rest alone', async () => {
    // A database indexed by the previous release: one active-or-not feed per
    // destination, no TTL on retired feeds, and an index no schema declares.
    const feeds = t.connection.collection('export_feeds');
    await feeds.dropIndex(FEED_DESTINATION_INDEX);
    await feeds.dropIndex('retiredAt_1');
    await feeds.createIndex(
      { organizationId: 1, propertyId: 1, destination: 1 },
      { unique: true, name: FEED_DESTINATION_INDEX },
    );
    await t.connection.collection('reservations').createIndex({ guestName: 1 });

    const changes = await syncAllIndexes(t.connection);
    const changed = changes.filter((change) => change.created.length || change.dropped.length);
    expect(changed).toEqual([
      {
        collection: 'export_feeds',
        created: expect.arrayContaining([FEED_DESTINATION_INDEX, 'retiredAt_1']) as string[],
        dropped: [FEED_DESTINATION_INDEX],
      },
      { collection: 'reservations', created: [], dropped: ['guestName_1'] },
    ]);
    expect(changed[0]?.created).toHaveLength(2);
    expect(changes.map((change) => change.collection)).toEqual(
      expect.arrayContaining(['alerts', 'conflicts', 'export_feeds', 'reservations', 'users']),
    );

    expect(await feeds.indexes()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: FEED_DESTINATION_INDEX,
          unique: true,
          partialFilterExpression: { retiredAt: null },
        }),
        expect.objectContaining({ name: 'retiredAt_1', expireAfterSeconds: 259_200 }),
      ]),
    );

    // Running it again changes nothing.
    const again = await syncAllIndexes(t.connection);
    expect(again.filter((change) => change.created.length || change.dropped.length)).toEqual([]);
  });
});
