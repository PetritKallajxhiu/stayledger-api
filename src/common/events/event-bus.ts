import { Injectable, Logger } from '@nestjs/common';
import type { DomainEventHandler, DomainEventName, DomainEvents } from './domain-events.js';

interface Registration {
  name: string;
  handler: (payload: never) => Promise<void> | void;
}

/**
 * Minimal typed event bus. `publish` awaits handlers one after another, so a
 * request that changes reservations returns only after conflicts and alerts
 * are up to date. A failing handler is logged with its event and does not
 * prevent the remaining handlers from running.
 */
@Injectable()
export class EventBus {
  private readonly logger = new Logger(EventBus.name);
  private readonly handlers = new Map<DomainEventName, Registration[]>();

  subscribe<K extends DomainEventName>(
    event: K,
    name: string,
    handler: DomainEventHandler<K>,
  ): void {
    const list = this.handlers.get(event) ?? [];
    list.push({ name, handler: handler });
    this.handlers.set(event, list);
  }

  async publish<K extends DomainEventName>(event: K, payload: DomainEvents[K]): Promise<void> {
    for (const { name, handler } of this.handlers.get(event) ?? []) {
      try {
        await (handler as DomainEventHandler<K>)(payload);
      } catch (error) {
        this.logger.error(
          { err: error, event, handler: name },
          `Handler ${name} failed for ${event}`,
        );
      }
    }
  }
}
