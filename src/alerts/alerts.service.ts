import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type {
  Alert as AlertDto,
  AlertListQuery,
  AlertSeverity,
  AlertType,
  Paginated,
} from '@stayledger/contracts';
import type { Model, Types } from 'mongoose';
import { ChannelConnection } from '../channels/schemas/connection.schema.js';
import { AppException } from '../common/http/app-exception.js';
import { pageWindow, toPage } from '../common/http/pagination.js';
import type { TenantContext } from '../common/http/request-context.js';
import { toObjectId } from '../common/mongo/object-id.js';
import { Clock } from '../common/time/clock.js';
import { AppConfig } from '../config/app-config.js';
import { MailService } from '../mail/mail.service.js';
import { mailTemplates } from '../mail/templates.js';
import { Membership, type MembershipRecord } from '../organizations/schemas/membership.schema.js';
import {
  Organization,
  type OrganizationRecord,
} from '../organizations/schemas/organization.schema.js';
import { Property } from '../properties/property.schema.js';
import { scoped } from '../tenancy/tenant-scope.js';
import { UsersService } from '../users/users.service.js';
import { Alert, type AlertRecord } from './alert.schema.js';

export interface OpenAlert {
  organizationId: Types.ObjectId;
  /** Stable identity of the condition, e.g. `feed_failing:<connectionId>`. */
  key: string;
  type: AlertType;
  severity: AlertSeverity;
  title: string;
  message: string;
  propertyId?: Types.ObjectId | null;
  connectionId?: Types.ObjectId | null;
  conflictId?: Types.ObjectId | null;
}

/** Roles that receive emails for critical alerts. */
const NOTIFIED_ROLES = ['owner', 'admin', 'manager'] as const;

@Injectable()
export class AlertsService {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    @InjectModel(Alert.name) private readonly alerts: Model<Alert>,
    @InjectModel(Membership.name) private readonly memberships: Model<Membership>,
    @InjectModel(Organization.name) private readonly organizations: Model<Organization>,
    @InjectModel(Property.name) private readonly properties: Model<Property>,
    @InjectModel(ChannelConnection.name) private readonly connections: Model<ChannelConnection>,
    private readonly users: UsersService,
    private readonly mail: MailService,
    private readonly config: AppConfig,
    private readonly clock: Clock,
  ) {}

  /**
   * Opens the alert for `key`, or refreshes the live one. Critical alerts email
   * the operations team once: when they open, or when a live alert escalates
   * to critical (e.g. a feed that has been failing for a day). Alerts about
   * demo data are stored like any other but never emailed.
   */
  async open(input: OpenAlert): Promise<void> {
    const existing = await this.alerts.findOne({
      organizationId: input.organizationId,
      key: input.key,
      active: true,
    });
    if (existing) {
      // Conditional on the severity read, so concurrent escalations email once.
      const updated = await this.alerts.updateOne(
        { _id: existing._id, severity: existing.severity },
        { $set: { title: input.title, message: input.message, severity: input.severity } },
      );
      const escalated = existing.severity !== 'critical' && input.severity === 'critical';
      if (escalated && updated.modifiedCount) await this.notify(input);
      return;
    }
    try {
      await this.alerts.create({
        organizationId: input.organizationId,
        key: input.key,
        type: input.type,
        severity: input.severity,
        status: 'open',
        active: true,
        title: input.title,
        message: input.message,
        propertyId: input.propertyId ?? null,
        connectionId: input.connectionId ?? null,
        conflictId: input.conflictId ?? null,
      });
    } catch (error) {
      // Another worker opened the same alert concurrently; the unique index kept one.
      if ((error as { code?: number }).code === 11000) return;
      throw error;
    }
    if (input.severity === 'critical') await this.notify(input);
  }

  /** Resolves the live alert for `key`, if any. */
  async resolve(organizationId: Types.ObjectId, key: string): Promise<void> {
    await this.alerts.updateOne(
      { organizationId, key, active: true },
      { $set: { status: 'resolved', active: false, resolvedAt: this.clock.now() } },
    );
  }

  /** Resolves every live alert whose key starts with `prefix` (e.g. when a connection is deleted). */
  async resolvePrefix(organizationId: Types.ObjectId, prefix: string): Promise<void> {
    await this.alerts.updateMany(
      {
        organizationId,
        active: true,
        key: { $regex: `^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}` },
      },
      { $set: { status: 'resolved', active: false, resolvedAt: this.clock.now() } },
    );
  }

  async list(tenant: TenantContext, query: AlertListQuery): Promise<Paginated<AlertDto>> {
    const window = pageWindow(query);
    const filter = scoped(tenant, {
      ...(query.status ? { status: query.status } : {}),
      ...(query.severity ? { severity: query.severity } : {}),
      ...(query.propertyId ? { propertyId: toObjectId(query.propertyId) } : {}),
    });
    const [items, total] = await Promise.all([
      this.alerts
        .find(filter)
        .sort({ active: -1, createdAt: -1 })
        .skip(window.skip)
        .limit(window.pageSize)
        .lean<AlertRecord[]>(),
      this.alerts.countDocuments(filter),
    ]);
    return toPage(items.map(toAlertDto), total, window);
  }

  async acknowledge(tenant: TenantContext, alertId: string): Promise<AlertDto> {
    const updated = await this.alerts
      .findOneAndUpdate(
        scoped(tenant, { _id: toObjectId(alertId), status: 'open' }),
        {
          $set: {
            status: 'acknowledged',
            acknowledgedBy: { id: toObjectId(tenant.userId), name: tenant.userName },
          },
        },
        { returnDocument: 'after' },
      )
      .lean<AlertRecord>();
    if (updated) return toAlertDto(updated);
    const current = await this.alerts
      .findOne(scoped(tenant, { _id: toObjectId(alertId) }))
      .lean<AlertRecord>();
    if (!current) throw AppException.notFound('Alert');
    return toAlertDto(current);
  }

  async counts(organizationId: Types.ObjectId): Promise<{ critical: number; warning: number }> {
    const [critical, warning] = await Promise.all([
      this.alerts.countDocuments({ organizationId, active: true, severity: 'critical' }),
      this.alerts.countDocuments({ organizationId, active: true, severity: 'warning' }),
    ]);
    return { critical, warning };
  }

  async latestActive(organizationId: Types.ObjectId, limit: number): Promise<AlertDto[]> {
    const items = await this.alerts
      .find({ organizationId, active: true })
      .sort({ severity: 1, createdAt: -1 })
      .limit(limit)
      .lean<AlertRecord[]>();
    return items.map(toAlertDto);
  }

  private async notify(input: OpenAlert): Promise<void> {
    try {
      if (await this.concernsDemoData(input)) return;
      const [organization, memberships] = await Promise.all([
        this.organizations.findById(input.organizationId).lean<OrganizationRecord>(),
        this.memberships
          .find({ organizationId: input.organizationId, role: { $in: NOTIFIED_ROLES } })
          .lean<MembershipRecord[]>(),
      ]);
      if (!organization || !memberships.length) return;
      const recipients = await this.users.findManyByIds(
        memberships.map((m) => m.userId.toHexString()),
      );
      const url = new URL(
        `/app/${organization._id.toHexString()}/alerts`,
        this.config.get('APP_URL'),
      ).toString();
      for (const user of recipients.filter((u) => u.emailVerifiedAt)) {
        await this.mail.send(
          mailTemplates.alert(user.email, organization.name, input.title, input.message, url),
        );
      }
    } catch (error) {
      // The alert itself is stored; a mail outage must not break the sync that raised it.
      this.logger.error({ err: error, key: input.key }, 'Failed to email critical alert');
    }
  }

  /**
   * Whether the alert is about a demo property or a demo calendar connection,
   * read from the stored documents. Only runs for alerts about to be emailed.
   */
  private async concernsDemoData(input: OpenAlert): Promise<boolean> {
    const { organizationId, propertyId, connectionId } = input;
    const [demoProperty, demoConnection] = await Promise.all([
      propertyId ? this.properties.exists({ _id: propertyId, organizationId, isDemo: true }) : null,
      connectionId
        ? this.connections.exists({ _id: connectionId, organizationId, isDemo: true })
        : null,
    ]);
    return demoProperty !== null || demoConnection !== null;
  }
}

export function toAlertDto(alert: AlertRecord): AlertDto {
  return {
    id: alert._id.toHexString(),
    type: alert.type,
    severity: alert.severity,
    status: alert.status,
    title: alert.title,
    message: alert.message,
    propertyId: alert.propertyId?.toHexString() ?? null,
    connectionId: alert.connectionId?.toHexString() ?? null,
    conflictId: alert.conflictId?.toHexString() ?? null,
    acknowledgedBy: alert.acknowledgedBy
      ? { id: alert.acknowledgedBy.id.toHexString(), name: alert.acknowledgedBy.name }
      : null,
    createdAt: alert.createdAt.toISOString(),
    updatedAt: alert.updatedAt.toISOString(),
    resolvedAt: alert.resolvedAt?.toISOString() ?? null,
  };
}
