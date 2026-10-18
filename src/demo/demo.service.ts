import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type DemoDataResult, nightsBetween, todayIn } from '@stayledger/contracts';
import type { Model, Types } from 'mongoose';
import { ActivityService } from '../activity/activity.service.js';
import { ConnectionsService } from '../channels/connections/connections.service.js';
import { ExportFeedsService } from '../channels/export-feeds/export-feeds.service.js';
import { SyncService } from '../channels/sync/sync.service.js';
import { EventBus } from '../common/events/event-bus.js';
import { AppException } from '../common/http/app-exception.js';
import type { TenantContext } from '../common/http/request-context.js';
import { toObjectId } from '../common/mongo/object-id.js';
import { Clock } from '../common/time/clock.js';
import { ComplianceEvaluator } from '../compliance/compliance-evaluator.js';
import { PropertyCompliance } from '../compliance/property-compliance.schema.js';
import { Organization } from '../organizations/schemas/organization.schema.js';
import { OrganizationsService } from '../organizations/organizations.service.js';
import { Property, type PropertyRecord } from '../properties/property.schema.js';
import { Reservation } from '../reservations/reservation.schema.js';
import { DemoDataRemover } from './demo-data.remover.js';
import {
  DEMO_PROPERTIES,
  type DemoProperty,
  demoFeedUrl,
  demoPriorNights,
  demoStayDates,
} from './demo-scenario.js';

interface CreatedProperty {
  spec: DemoProperty;
  record: PropertyRecord;
}

/**
 * Loads and removes the demo workspace. Loading is all-or-nothing: if any
 * step fails, everything created so far is removed again.
 */
@Injectable()
export class DemoService {
  private readonly logger = new Logger(DemoService.name);

  constructor(
    @InjectModel(Organization.name) private readonly organizations: Model<Organization>,
    @InjectModel(Property.name) private readonly properties: Model<Property>,
    @InjectModel(Reservation.name) private readonly reservations: Model<Reservation>,
    @InjectModel(PropertyCompliance.name) private readonly compliance: Model<PropertyCompliance>,
    private readonly connections: ConnectionsService,
    private readonly sync: SyncService,
    private readonly exportFeeds: ExportFeedsService,
    private readonly evaluator: ComplianceEvaluator,
    private readonly organizationsService: OrganizationsService,
    private readonly remover: DemoDataRemover,
    private readonly activity: ActivityService,
    private readonly events: EventBus,
    private readonly clock: Clock,
  ) {}

  async load(tenant: TenantContext): Promise<DemoDataResult> {
    // Claiming the flag first makes concurrent loads safe: only one request wins.
    const claimed = await this.organizations.updateOne(
      { _id: tenant.organizationObjectId, hasDemoData: { $ne: true } },
      { $set: { hasDemoData: true } },
    );
    if (claimed.modifiedCount === 0) {
      throw AppException.conflict('This workspace already has demo data. Remove it first.');
    }
    try {
      return await this.populate(tenant);
    } catch (error) {
      this.logger.error(
        { err: error, organizationId: tenant.organizationId },
        'Loading demo data failed; removing what was created',
      );
      await this.remover.purge(tenant.organizationObjectId);
      await this.organizationsService.setDemoFlag(tenant.organizationObjectId, false);
      throw error;
    }
  }

  async remove(tenant: TenantContext): Promise<void> {
    const removed = await this.remover.purge(tenant.organizationObjectId);
    await this.organizationsService.setDemoFlag(tenant.organizationObjectId, false);
    if (removed > 0) {
      await this.activity.byMember(tenant, {
        type: 'demo.removed',
        summary: `Demo data removed (${removed} demo properties)`,
        entity: { type: 'organization', id: tenant.organizationObjectId },
      });
    }
  }

  private async populate(tenant: TenantContext): Promise<DemoDataResult> {
    const organizationId = tenant.organizationObjectId;
    const created = await this.createProperties(organizationId);
    let connections = 0;
    for (const property of created) {
      connections += await this.connectCalendars(organizationId, property);
    }
    await this.addManualEntries(organizationId, created);
    const tracked = await this.configureCompliance(organizationId, created);
    for (const property of created) await this.createExportFeeds(organizationId, property);

    await this.events.publish('reservations.changed', {
      organizationId: tenant.organizationId,
      propertyIds: created.map(({ record }) => record._id.toHexString()),
      cause: 'demo',
    });
    for (const propertyId of tracked) {
      await this.events.publish('compliance.changed', {
        organizationId: tenant.organizationId,
        propertyId: propertyId.toHexString(),
      });
    }
    const reservations = await this.reservations.countDocuments({
      organizationId,
      propertyId: { $in: created.map(({ record }) => record._id) },
      kind: 'reservation',
      status: { $ne: 'cancelled' },
    });
    await this.activity.byMember(tenant, {
      type: 'demo.loaded',
      summary: `Demo data loaded: ${created.length} properties and ${connections} calendar connections`,
      entity: { type: 'organization', id: organizationId },
    });
    return { properties: created.length, connections, reservations };
  }

  /** Created directly: demo properties never count towards plan limits. */
  private async createProperties(organizationId: Types.ObjectId): Promise<CreatedProperty[]> {
    const created: CreatedProperty[] = [];
    for (const spec of DEMO_PROPERTIES) {
      const record = await this.properties.create({
        organizationId,
        name: spec.name,
        nickname: spec.nickname,
        address: { city: spec.city, country: spec.country },
        timezone: spec.timezone,
        unitType: spec.unitType,
        bedrooms: spec.bedrooms,
        maxGuests: spec.maxGuests,
        color: spec.color,
        isDemo: true,
      });
      created.push({ spec, record: record.toObject<PropertyRecord>() });
    }
    return created;
  }

  /** Creates the property's demo connections and imports each feed once. */
  private async connectCalendars(
    organizationId: Types.ObjectId,
    property: CreatedProperty,
  ): Promise<number> {
    for (const channel of property.spec.channels) {
      const connection = await this.connections.createDemoConnection(
        organizationId,
        property.record._id,
        channel,
        demoFeedUrl(property.spec.scenario, channel),
      );
      await this.sync.syncConnection(connection.id, 'initial');
    }
    return property.spec.channels.length;
  }

  private async addManualEntries(
    organizationId: Types.ObjectId,
    created: readonly CreatedProperty[],
  ): Promise<void> {
    const now = this.clock.now();
    const entries = created.flatMap(({ spec, record }) => {
      const today = todayIn(spec.timezone, now);
      return spec.manualEntries.map((entry) => {
        const { checkIn, checkOut } = demoStayDates(today, entry);
        return {
          organizationId,
          propertyId: record._id,
          kind: entry.kind,
          status: 'confirmed' as const,
          source: 'demo' as const,
          channel: entry.kind === 'reservation' ? ('direct' as const) : null,
          checkIn,
          checkOut,
          nights: nightsBetween(checkIn, checkOut),
          guestName: entry.guestName ?? null,
          blockReason: entry.blockReason ?? null,
          notes: entry.notes,
          isDemo: true,
        };
      });
    });
    if (entries.length) await this.reservations.insertMany(entries);
  }

  /**
   * Tracks the properties that have a compliance scenario. Prior nights are
   * derived from what was just imported, so the demo shows the intended
   * level whatever today's date is.
   */
  private async configureCompliance(
    organizationId: Types.ObjectId,
    created: readonly CreatedProperty[],
  ): Promise<Types.ObjectId[]> {
    const tracked = created.flatMap(({ spec, record }) =>
      spec.compliance ? [{ settings: spec.compliance, record }] : [],
    );
    const settingsById = new Map(
      tracked.map(({ settings, record }) => [record._id.toHexString(), settings]),
    );
    const statuses = await this.evaluator.statuses(
      organizationId,
      tracked.map(({ record }) => record),
      { limitEnforcement: false },
    );
    await this.compliance.insertMany(
      statuses.flatMap((status) => {
        const settings = settingsById.get(status.propertyId);
        if (!settings) return [];
        return [
          {
            organizationId,
            propertyId: toObjectId(status.propertyId),
            jurisdiction: settings.jurisdiction,
            capOverride: null,
            registrationNumber: settings.registrationNumber,
            priorNights: demoPriorNights(settings.targetNights, status.bookedNights),
            priorNightsYear: status.year,
            enforceInExportFeeds: settings.enforceInExportFeeds,
            bufferNights: settings.bufferNights,
            isDemo: true,
          },
        ];
      }),
    );
    return tracked.map(({ record }) => record._id);
  }

  private async createExportFeeds(
    organizationId: Types.ObjectId,
    property: CreatedProperty,
  ): Promise<void> {
    for (const destination of property.spec.exportDestinations) {
      await this.exportFeeds.createDemoFeed(organizationId, property.record._id, destination);
    }
  }
}
