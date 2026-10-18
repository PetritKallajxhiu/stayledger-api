import { Injectable } from '@nestjs/common';
import {
  CHANNEL_CATALOG,
  type ConnectionHealth,
  SYNC_ERROR_HELP,
  type SyncErrorCode,
  type SyncRunStats,
  type SyncRunStatus,
} from '@stayledger/contracts';
import { ActivityService } from '../../activity/activity.service.js';
import { AlertsService } from '../../alerts/alerts.service.js';
import { EventBus } from '../../common/events/event-bus.js';
import type { PropertyRecord } from '../../properties/property.schema.js';
import { calendarSubject, feedAlertKey } from '../channel-text.js';
import type { ChannelConnectionRecord } from '../schemas/connection.schema.js';
import { feedFailingSeverity } from './sync-policy.js';

export interface SyncReport {
  /** Connection state before the sync. */
  connection: ChannelConnectionRecord;
  property: Pick<PropertyRecord, '_id' | 'name'>;
  status: SyncRunStatus;
  stats: SyncRunStats;
  errorCode: SyncErrorCode | null;
  health: ConnectionHealth;
  consecutiveFailures: number;
  finishedAt: Date;
}

function importSummary(stats: SyncRunStats): string {
  return [
    stats.added ? `${stats.added} new` : null,
    stats.updated ? `${stats.updated} changed` : null,
    stats.cancelled ? `${stats.cancelled} cancelled` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

/** Everything a finished sync tells the rest of the system: domain events, alerts and activity. */
@Injectable()
export class SyncReporter {
  constructor(
    private readonly alerts: AlertsService,
    private readonly activity: ActivityService,
    private readonly events: EventBus,
  ) {}

  async report(report: SyncReport): Promise<void> {
    const { connection, property, stats } = report;
    const organizationId = connection.organizationId.toHexString();
    const propertyId = property._id.toHexString();
    const imported = report.status === 'success' || report.status === 'held_back';

    if (imported && stats.added + stats.updated + stats.cancelled > 0) {
      await this.events.publish('reservations.changed', {
        organizationId,
        propertyIds: [propertyId],
        cause: 'sync',
      });
    }
    await this.updateAlerts(report);
    await this.recordActivity(report, imported);
    await this.events.publish('connection.synced', {
      organizationId,
      connectionId: connection._id.toHexString(),
      propertyId,
      status: report.status,
      previousHealth: connection.health,
      health: report.health,
    });
  }

  private async updateAlerts(report: SyncReport): Promise<void> {
    const { connection, property } = report;
    const connectionId = connection._id.toHexString();
    const channelName = CHANNEL_CATALOG[connection.channel].name;
    const target = {
      organizationId: connection.organizationId,
      propertyId: property._id,
      connectionId: connection._id,
    };

    if (report.errorCode) {
      const severity = feedFailingSeverity(
        report.consecutiveFailures,
        connection.lastSuccessAt ?? connection.createdAt,
        report.finishedAt,
      );
      if (!severity) return;
      await this.alerts.open({
        ...target,
        key: feedAlertKey.failing(connectionId),
        type: 'feed_failing',
        severity,
        title: `Calendar feed failing: ${channelName} for ${property.name}`,
        message: SYNC_ERROR_HELP[report.errorCode],
      });
      return;
    }

    await this.alerts.resolve(connection.organizationId, feedAlertKey.failing(connectionId));
    if (report.status === 'held_back') {
      await this.alerts.open({
        ...target,
        key: feedAlertKey.suspicious(connectionId),
        type: 'feed_suspicious',
        severity: 'warning',
        title: `Calendar feed looks incomplete: ${channelName} for ${property.name}`,
        message:
          `The ${channelName} calendar suddenly lost most of its upcoming dates, so we did not cancel anything. ` +
          `Check the calendar on ${channelName}, and copy a fresh export link if it was reset.`,
      });
    } else {
      await this.alerts.resolve(connection.organizationId, feedAlertKey.suspicious(connectionId));
    }
  }

  private async recordActivity(report: SyncReport, imported: boolean): Promise<void> {
    const { connection, property, stats } = report;
    const subject = calendarSubject(connection.channel, property.name);
    const base = {
      organizationId: connection.organizationId,
      propertyId: property._id,
      entity: { type: 'connection' as const, id: connection._id },
    };
    if (report.errorCode && connection.consecutiveFailures === 0) {
      await this.activity.record({
        ...base,
        type: 'connection.sync_failed',
        summary: `${subject} stopped syncing: ${SYNC_ERROR_HELP[report.errorCode]}`,
      });
    }
    if (!report.errorCode && connection.consecutiveFailures > 0) {
      await this.activity.record({
        ...base,
        type: 'connection.recovered',
        summary: `${subject} is syncing again`,
      });
    }
    if (imported && stats.added + stats.cancelled > 0) {
      await this.activity.record({
        ...base,
        type: 'reservation.imported',
        summary: `${subject}: ${importSummary(stats)}`,
      });
    }
  }
}
