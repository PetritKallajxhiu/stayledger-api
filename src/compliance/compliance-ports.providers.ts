import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type ComplianceLevel, type IsoDate, startOfYear } from '@stayledger/contracts';
import type { Model, Types } from 'mongoose';
import { EntitlementsService } from '../organizations/entitlements.service.js';
import { Property } from '../properties/property.schema.js';
import { yearOf } from './compliance-calculator.js';
import { ComplianceEvaluator, type EvaluatedProperty } from './compliance-evaluator.js';
import { ComplianceEnforcement, ComplianceLevels } from './compliance-ports.js';
import { PropertyCompliance, type PropertyComplianceRecord } from './property-compliance.schema.js';

const PROPERTY_FIELDS = { name: 1, timezone: 1 } as const;

/** Closes export feeds for the rest of the year once a property reaches its cap. */
@Injectable()
export class ComplianceEnforcementService extends ComplianceEnforcement {
  constructor(
    @InjectModel(PropertyCompliance.name) private readonly settings: Model<PropertyCompliance>,
    @InjectModel(Property.name) private readonly properties: Model<Property>,
    private readonly evaluator: ComplianceEvaluator,
    private readonly entitlements: EntitlementsService,
  ) {
    super();
  }

  async enforcementBlock(
    organizationId: Types.ObjectId,
    propertyId: Types.ObjectId,
    today: IsoDate,
  ): Promise<{ start: IsoDate; end: IsoDate } | null> {
    // Export feeds are fetched often: settle the common "not enforcing" case with one query.
    const record = await this.settings
      .findOne({ organizationId, propertyId })
      .lean<PropertyComplianceRecord>();
    if (!record?.enforceInExportFeeds || !record.jurisdiction) return null;

    const [property, entitlements] = await Promise.all([
      this.properties
        .findOne({ organizationId, _id: propertyId }, PROPERTY_FIELDS)
        .lean<EvaluatedProperty>(),
      this.entitlements.entitlements(organizationId),
    ]);
    if (!property || !entitlements.limitEnforcement) return null;

    const [status] = await this.evaluator.evaluate(
      organizationId,
      [property],
      new Map([[propertyId.toHexString(), record]]),
      { today, limitEnforcement: true },
    );
    return status?.enforcementActive ? { start: today, end: startOfYear(yearOf(today) + 1) } : null;
  }
}

/** Current-year compliance level per property, for list views. */
@Injectable()
export class ComplianceLevelsService extends ComplianceLevels {
  constructor(
    @InjectModel(Property.name) private readonly properties: Model<Property>,
    private readonly evaluator: ComplianceEvaluator,
  ) {
    super();
  }

  async levels(
    organizationId: Types.ObjectId,
    propertyIds: Types.ObjectId[],
  ): Promise<Map<string, ComplianceLevel>> {
    const levels = new Map<string, ComplianceLevel>(
      propertyIds.map((id) => [id.toHexString(), 'not_tracked']),
    );
    const tracked = await this.evaluator.loadSettings(organizationId, propertyIds, {
      trackedOnly: true,
    });
    if (!tracked.size) return levels;
    const properties = await this.properties
      .find(
        { organizationId, _id: { $in: [...tracked.values()].map((s) => s.propertyId) } },
        PROPERTY_FIELDS,
      )
      .lean<EvaluatedProperty[]>();
    // Levels never depend on enforcement, so the plan does not need to be read.
    const statuses = await this.evaluator.evaluate(organizationId, properties, tracked, {
      limitEnforcement: false,
    });
    for (const status of statuses) levels.set(status.propertyId, status.level);
    return levels;
  }
}
