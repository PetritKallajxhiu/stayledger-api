import { Injectable, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ComplianceStatus } from '@stayledger/contracts';
import type { Model, Types } from 'mongoose';
import { AlertsService } from '../alerts/alerts.service.js';
import { EventBus } from '../common/events/event-bus.js';
import { isObjectIdString, toObjectId } from '../common/mongo/object-id.js';
import { EntitlementsService } from '../organizations/entitlements.service.js';
import { Property } from '../properties/property.schema.js';
import {
  capApproachingText,
  capReachedText,
  registrationMissingText,
} from './compliance-alert-text.js';
import { ruleFor } from './compliance-calculator.js';
import { ComplianceEvaluator, type EvaluatedProperty } from './compliance-evaluator.js';

const HANDLER = 'compliance-alerts';

const capKeys = (propertyId: string, year: number) => ({
  approaching: `cap_approaching:${propertyId}:${year}`,
  reached: `cap_reached:${propertyId}:${year}`,
});
const registrationKey = (propertyId: string) => `registration_missing:${propertyId}`;

/**
 * Keeps night-cap and registration alerts in step with the data. Every
 * refresh recomputes the current year from scratch, so handling an event twice
 * (or missing one and catching up on the next) is harmless.
 */
@Injectable()
export class ComplianceAlerts implements OnModuleInit {
  constructor(
    @InjectModel(Property.name) private readonly properties: Model<Property>,
    private readonly evaluator: ComplianceEvaluator,
    private readonly entitlements: EntitlementsService,
    private readonly alerts: AlertsService,
    private readonly events: EventBus,
  ) {}

  onModuleInit(): void {
    this.events.subscribe('reservations.changed', HANDLER, (event) =>
      this.refresh(event.organizationId, event.propertyIds),
    );
    this.events.subscribe('compliance.changed', HANDLER, (event) =>
      this.refresh(event.organizationId, [event.propertyId]),
    );
    this.events.subscribe('property.archived', HANDLER, (event) =>
      this.refresh(event.organizationId, [event.propertyId]),
    );
  }

  async refresh(organizationId: string, propertyIds: string[]): Promise<void> {
    const orgId = toObjectId(organizationId);
    const ids = [...new Set(propertyIds)].filter(isObjectIdString);
    if (!ids.length) return;
    const properties = await this.properties
      .find(
        { organizationId: orgId, _id: { $in: ids.map(toObjectId) }, status: 'active' },
        { name: 1, timezone: 1 },
      )
      .lean<EvaluatedProperty[]>();

    // Archived or deleted properties no longer need watching.
    const active = new Set(properties.map((property) => property._id.toHexString()));
    for (const id of ids.filter((id) => !active.has(id))) await this.clear(orgId, id);
    if (!properties.length) return;

    const { limitEnforcement } = await this.entitlements.entitlements(orgId);
    const tracked = await this.evaluator.loadSettings(
      orgId,
      properties.map((property) => property._id),
      { trackedOnly: true },
    );
    const statuses = await this.evaluator.evaluate(orgId, properties, tracked, {
      limitEnforcement,
      trackedOnly: true,
    });
    for (const status of statuses) await this.apply(orgId, status);
  }

  private async apply(organizationId: Types.ObjectId, status: ComplianceStatus): Promise<void> {
    const propertyId = toObjectId(status.propertyId);
    const rule = ruleFor(status.settings);
    const keys = capKeys(status.propertyId, status.year);
    const previous = capKeys(status.propertyId, status.year - 1);
    // Last year's cap no longer applies once the year has turned.
    await this.alerts.resolve(organizationId, previous.approaching);
    await this.alerts.resolve(organizationId, previous.reached);

    if (rule && status.cap !== null && status.level === 'approaching') {
      await this.alerts.open({
        organizationId,
        key: keys.approaching,
        type: 'cap_approaching',
        severity: 'warning',
        propertyId,
        ...capApproachingText(status, rule, status.cap),
      });
      await this.alerts.resolve(organizationId, keys.reached);
    } else if (
      rule &&
      status.cap !== null &&
      (status.level === 'at_limit' || status.level === 'over_limit')
    ) {
      await this.alerts.open({
        organizationId,
        key: keys.reached,
        type: 'cap_reached',
        severity: 'critical',
        propertyId,
        ...capReachedText(status, rule, status.cap),
      });
      await this.alerts.resolve(organizationId, keys.approaching);
    } else {
      await this.alerts.resolve(organizationId, keys.approaching);
      await this.alerts.resolve(organizationId, keys.reached);
    }

    if (rule && status.registration.required && !status.registration.provided) {
      await this.alerts.open({
        organizationId,
        key: registrationKey(status.propertyId),
        type: 'registration_missing',
        severity: 'warning',
        propertyId,
        ...registrationMissingText(status.propertyName, rule),
      });
    } else {
      await this.alerts.resolve(organizationId, registrationKey(status.propertyId));
    }
  }

  private async clear(organizationId: Types.ObjectId, propertyId: string): Promise<void> {
    await this.alerts.resolvePrefix(organizationId, `cap_approaching:${propertyId}:`);
    await this.alerts.resolvePrefix(organizationId, `cap_reached:${propertyId}:`);
    await this.alerts.resolve(organizationId, registrationKey(propertyId));
  }
}
