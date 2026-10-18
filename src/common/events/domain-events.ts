import type { ConnectionHealth, SyncRunStatus } from '@stayledger/contracts';

/**
 * In-process domain events. They decouple modules that react to changes
 * (conflict detection, compliance, alerts) from the modules that make them
 * (sync, manual edits), without circular module imports.
 */
export interface DomainEvents {
  /** Reservations or blocks of these properties were created, changed, cancelled or removed. */
  'reservations.changed': {
    organizationId: string;
    propertyIds: string[];
    cause: 'sync' | 'manual' | 'demo' | 'connection_removed' | 'property_archived';
  };
  /** A calendar connection finished a sync attempt. */
  'connection.synced': {
    organizationId: string;
    connectionId: string;
    propertyId: string;
    status: SyncRunStatus;
    previousHealth: ConnectionHealth;
    health: ConnectionHealth;
  };
  /** A calendar connection was deleted. */
  'connection.removed': {
    organizationId: string;
    connectionId: string;
    propertyId: string;
  };
  /** Compliance settings for a property changed (jurisdiction, cap, enforcement). */
  'compliance.changed': {
    organizationId: string;
    propertyId: string;
  };
  /** A property was archived; dependants should stop treating it as active. */
  'property.archived': {
    organizationId: string;
    propertyId: string;
  };
}

export type DomainEventName = keyof DomainEvents;
export type DomainEventHandler<K extends DomainEventName> = (
  payload: DomainEvents[K],
) => Promise<void> | void;
