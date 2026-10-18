import type { ActorRef, Id, IsoDateTime, PageQuery } from './common.js';

export const ALERT_TYPES = [
  'feed_failing',
  'feed_suspicious',
  'double_booking',
  'reservation_overlaps_block',
  'cap_approaching',
  'cap_reached',
  'registration_missing',
] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

export const ALERT_SEVERITIES = ['critical', 'warning', 'info'] as const;
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number];

export const ALERT_STATUSES = ['open', 'acknowledged', 'resolved'] as const;
/**
 * Alerts are stateful: they open when a condition starts, can be acknowledged
 * by a member, and resolve automatically when the condition clears.
 */
export type AlertStatus = (typeof ALERT_STATUSES)[number];

export interface Alert {
  id: Id;
  type: AlertType;
  severity: AlertSeverity;
  status: AlertStatus;
  title: string;
  message: string;
  propertyId: Id | null;
  connectionId: Id | null;
  conflictId: Id | null;
  acknowledgedBy: { id: Id; name: string } | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  resolvedAt: IsoDateTime | null;
}

export interface AlertListQuery extends PageQuery {
  status?: AlertStatus;
  severity?: AlertSeverity;
  propertyId?: Id;
}

export const ACTIVITY_TYPES = [
  'property.created',
  'property.updated',
  'property.archived',
  'property.restored',
  'connection.created',
  'connection.updated',
  'connection.deleted',
  'connection.sync_failed',
  'connection.recovered',
  'export_feed.created',
  'export_feed.regenerated',
  'export_feed.deleted',
  'reservation.imported',
  'reservation.changed',
  'reservation.cancelled',
  'reservation.created',
  'reservation.updated',
  'conflict.detected',
  'conflict.resolved',
  'compliance.updated',
  'member.invited',
  'member.joined',
  'member.role_changed',
  'member.removed',
  'organization.updated',
  'demo.loaded',
  'demo.removed',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export interface ActivityEvent {
  id: Id;
  type: ActivityType;
  actor: ActorRef;
  /** Human-readable, already formatted: "Booking.com calendar for Canal 2B connected". */
  summary: string;
  propertyId: Id | null;
  entity: {
    type:
      | 'property'
      | 'connection'
      | 'export_feed'
      | 'reservation'
      | 'conflict'
      | 'member'
      | 'organization';
    id: Id;
  } | null;
  createdAt: IsoDateTime;
}

export interface ActivityListQuery extends PageQuery {
  propertyId?: Id;
}
