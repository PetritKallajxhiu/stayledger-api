import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type ComplianceOverview,
  type ComplianceStatus,
  JURISDICTIONS,
  type PlanEntitlements,
  todayIn,
} from '@stayledger/contracts';
import type { Model } from 'mongoose';
import { ActivityService } from '../activity/activity.service.js';
import { EventBus } from '../common/events/event-bus.js';
import { AppException } from '../common/http/app-exception.js';
import type { TenantContext } from '../common/http/request-context.js';
import { toObjectId } from '../common/mongo/object-id.js';
import { Clock } from '../common/time/clock.js';
import { EntitlementsService } from '../organizations/entitlements.service.js';
import { OrganizationsService } from '../organizations/organizations.service.js';
import { Property } from '../properties/property.schema.js';
import { scoped } from '../tenancy/tenant-scope.js';
import { yearOf } from './compliance-calculator.js';
import { ComplianceEvaluator, type EvaluatedProperty } from './compliance-evaluator.js';
import type { UpdatePropertyComplianceDto } from './dto.js';
import { PropertyCompliance } from './property-compliance.schema.js';

const PROPERTY_FIELDS = { name: 1, timezone: 1 } as const;

@Injectable()
export class ComplianceService {
  constructor(
    @InjectModel(PropertyCompliance.name) private readonly settings: Model<PropertyCompliance>,
    @InjectModel(Property.name) private readonly properties: Model<Property>,
    private readonly evaluator: ComplianceEvaluator,
    private readonly organizations: OrganizationsService,
    private readonly entitlements: EntitlementsService,
    private readonly activity: ActivityService,
    private readonly events: EventBus,
    private readonly clock: Clock,
  ) {}

  /** Active properties, tracked ones first, then by name. */
  async overview(tenant: TenantContext, year?: number): Promise<ComplianceOverview> {
    const organization = await this.organizations.load(tenant.organizationObjectId);
    const resolvedYear = year ?? yearOf(todayIn(organization.timezone, this.clock.now()));
    const properties = await this.properties
      .find(scoped(tenant, { status: 'active' }), PROPERTY_FIELDS)
      .lean<EvaluatedProperty[]>();
    const statuses = await this.evaluator.statuses(tenant.organizationObjectId, properties, {
      year: resolvedYear,
      limitEnforcement: this.entitlements.entitlementsFor(organization).limitEnforcement,
    });
    statuses.sort(
      (a, b) =>
        Number(b.level !== 'not_tracked') - Number(a.level !== 'not_tracked') ||
        a.propertyName.localeCompare(b.propertyName),
    );
    return { year: resolvedYear, statuses };
  }

  async forProperty(
    tenant: TenantContext,
    propertyId: string,
    year?: number,
  ): Promise<ComplianceStatus> {
    const property = await this.findProperty(tenant, propertyId);
    const entitlements = await this.entitlements.entitlements(tenant.organizationObjectId);
    return this.statusOf(tenant, property, entitlements, year);
  }

  /**
   * Saves the property's settings. Omitted fields keep their stored value;
   * `jurisdiction: null` stops tracking but keeps the rest for later.
   */
  async update(
    tenant: TenantContext,
    propertyId: string,
    dto: UpdatePropertyComplianceDto,
  ): Promise<ComplianceStatus> {
    const property = await this.findProperty(tenant, propertyId);
    const entitlements = await this.entitlements.entitlements(tenant.organizationObjectId);
    assertEntitled(dto, entitlements);

    const filter = scoped(tenant, { propertyId: property._id });
    const existing = await this.settings.findOne(filter, { capOverride: 1 }).lean();
    const capOverride =
      dto.capOverride !== undefined ? dto.capOverride : (existing?.capOverride ?? null);
    if (dto.jurisdiction === 'custom' && capOverride === null) {
      throw AppException.validation([
        { field: 'capOverride', message: 'Set the annual night cap for a custom rule.' },
      ]);
    }

    const changes: Partial<PropertyCompliance> = {
      jurisdiction: dto.jurisdiction,
      ...(dto.capOverride !== undefined ? { capOverride: dto.capOverride } : {}),
      ...(dto.registrationNumber !== undefined
        ? { registrationNumber: dto.registrationNumber }
        : {}),
      ...(dto.priorNights !== undefined
        ? {
            priorNights: dto.priorNights,
            // Prior nights describe the year in progress where the property is.
            priorNightsYear: yearOf(todayIn(property.timezone, this.clock.now())),
          }
        : {}),
      ...(dto.enforceInExportFeeds !== undefined
        ? { enforceInExportFeeds: dto.enforceInExportFeeds }
        : {}),
      ...(dto.bufferNights !== undefined ? { bufferNights: dto.bufferNights } : {}),
    };
    try {
      await this.settings.updateOne(
        filter,
        { $set: changes },
        { upsert: true, runValidators: true },
      );
    } catch (error) {
      // Two first saves raced and the unique index kept one document: update that one.
      if ((error as { code?: number }).code !== 11000) throw error;
      await this.settings.updateOne(filter, { $set: changes }, { runValidators: true });
    }

    const id = property._id.toHexString();
    await this.events.publish('compliance.changed', {
      organizationId: tenant.organizationId,
      propertyId: id,
    });
    await this.activity.byMember(tenant, {
      type: 'compliance.updated',
      summary: dto.jurisdiction
        ? `Compliance settings updated for ${property.name}: ${JURISDICTIONS[dto.jurisdiction].name}`
        : `Night-cap tracking turned off for ${property.name}`,
      propertyId: property._id,
      entity: { type: 'property', id: property._id },
    });
    return this.statusOf(tenant, property, entitlements);
  }

  private async findProperty(
    tenant: TenantContext,
    propertyId: string,
  ): Promise<EvaluatedProperty> {
    const property = await this.properties
      .findOne(scoped(tenant, { _id: toObjectId(propertyId) }), PROPERTY_FIELDS)
      .lean<EvaluatedProperty>();
    if (!property) throw AppException.notFound('Property');
    return property;
  }

  private async statusOf(
    tenant: TenantContext,
    property: EvaluatedProperty,
    entitlements: PlanEntitlements,
    year?: number,
  ): Promise<ComplianceStatus> {
    const [status] = await this.evaluator.statuses(tenant.organizationObjectId, [property], {
      year,
      limitEnforcement: entitlements.limitEnforcement,
    });
    return status!;
  }
}

/**
 * Tracking and enforcement are plan features. Turning tracking off is always
 * allowed, so a downgraded workspace can silence its compliance alerts.
 */
function assertEntitled(dto: UpdatePropertyComplianceDto, entitlements: PlanEntitlements): void {
  if (dto.jurisdiction !== null && !entitlements.complianceTracking) {
    throw new AppException(
      HttpStatus.CONFLICT,
      'plan_limit_reached',
      'Night-cap and registration tracking is not included in your plan.',
    );
  }
  if (dto.enforceInExportFeeds === true && !entitlements.limitEnforcement) {
    throw new AppException(
      HttpStatus.CONFLICT,
      'plan_limit_reached',
      'Blocking export feeds at the night limit is not included in your plan.',
    );
  }
}
