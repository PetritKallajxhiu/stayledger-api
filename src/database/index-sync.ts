import type { Connection, Model } from 'mongoose';

/** What syncing one collection's indexes changed. */
export interface IndexChanges {
  collection: string;
  created: string[];
  dropped: string[];
}

/** `diffIndexes({ indexOptionsToCreate: true })` lists keys with their options. */
type IndexToCreate = [Record<string, unknown>, { name?: string } | undefined];

/** The index name MongoDB derives from the keys unless the schema names it. */
function indexName([keys, options]: IndexToCreate): string {
  return (
    options?.name ??
    Object.entries(keys)
      .map(([field, direction]) => `${field}_${String(direction)}`)
      .join('_')
  );
}

async function syncModel(model: Model<unknown>): Promise<IndexChanges> {
  const diff = await model.diffIndexes({ indexOptionsToCreate: true });
  const dropped = await model.syncIndexes();
  return {
    collection: model.collection.collectionName,
    created: (diff.toCreate as IndexToCreate[]).map(indexName),
    dropped,
  };
}

/**
 * Makes every collection's indexes match the schemas of the models registered
 * on `connection`: creates missing indexes and drops those no schema declares.
 * An index whose options changed (e.g. a unique index that became partial) is
 * dropped and created again. Runs whatever `autoIndex` says, which is how
 * production applies index changes.
 */
export async function syncAllIndexes(connection: Connection): Promise<IndexChanges[]> {
  const models = Object.values(connection.models).sort((a, b) =>
    a.collection.collectionName.localeCompare(b.collection.collectionName),
  );
  const changes: IndexChanges[] = [];
  for (const model of models) changes.push(await syncModel(model as Model<unknown>));
  return changes;
}
