import type { SchemaOptions } from 'mongoose';

/**
 * Options every schema uses.
 *
 * `strictQuery: 'throw'` turns a misspelled filter key (e.g. `organisationId`)
 * into an error instead of silently matching every tenant's documents, and
 * `strict: 'throw'` rejects writes of undeclared fields.
 */
export function schemaOptions(collection: string, extra: SchemaOptions = {}): SchemaOptions {
  return {
    collection,
    timestamps: true,
    versionKey: false,
    strict: 'throw',
    strictQuery: 'throw',
    ...extra,
  };
}
