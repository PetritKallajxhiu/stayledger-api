import { EventBus } from './event-bus.js';

describe('EventBus', () => {
  it('runs handlers in order and isolates failures', async () => {
    const bus = new EventBus();
    const calls: string[] = [];
    bus.subscribe('compliance.changed', 'first', () => {
      calls.push('first');
    });
    bus.subscribe('compliance.changed', 'broken', () => {
      throw new Error('boom');
    });
    bus.subscribe('compliance.changed', 'last', async (payload) => {
      await Promise.resolve();
      calls.push(`last:${payload.propertyId}`);
    });

    await bus.publish('compliance.changed', { organizationId: 'o', propertyId: 'p' });
    expect(calls).toEqual(['first', 'last:p']);
  });
});
