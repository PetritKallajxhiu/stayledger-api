import { CHANNEL_CATALOG, type ChannelKey, type ExportDestination } from '@stayledger/contracts';

/** "Airbnb calendar for Canal House Loft": how activity, alerts and messages name a connection. */
export function calendarSubject(channel: ChannelKey, propertyName: string): string {
  return `${CHANNEL_CATALOG[channel].name} calendar for ${propertyName}`;
}

export function destinationName(destination: ExportDestination): string {
  return destination === 'any' ? 'any platform' : CHANNEL_CATALOG[destination].name;
}

/** Alert keys are per connection, so deleting a connection can resolve exactly its alerts. */
export const feedAlertKey = {
  failing: (connectionId: string) => `feed_failing:${connectionId}`,
  suspicious: (connectionId: string) => `feed_suspicious:${connectionId}`,
};
