import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type ActivityType,
  type IsoDate,
  nightsBetween,
  type Paginated,
  type Reservation as ReservationDto,
  type ReservationKind,
  type ReservationSort,
} from '@stayledger/contracts';
import type { Model, SortOrder, Types } from 'mongoose';
import { ActivityService } from '../activity/activity.service.js';
import { AppException } from '../common/http/app-exception.js';
import { escapeRegex, pageWindow, toPage } from '../common/http/pagination.js';
import type { TenantContext } from '../common/http/request-context.js';
import { EventBus } from '../common/events/event-bus.js';
import { toObjectId } from '../common/mongo/object-id.js';
import { Clock } from '../common/time/clock.js';
import { PropertiesService } from '../properties/properties.service.js';
import type { PropertyRecord } from '../properties/property.schema.js';
import { scoped } from '../tenancy/tenant-scope.js';
import { ConflictsService } from './conflicts/conflicts.service.js';
import { EchoLookupService } from './conflicts/echo-lookup.service.js';
import type { CreateReservationDto, ReservationListQueryDto, UpdateReservationDto } from './dto.js';
import { importedFrom, isImported, planReservationUpdate } from './reservation-rules.js';
import { toReservationDto } from './reservation.presenter.js';
import { Reservation, type ReservationRecord } from './reservation.schema.js';
import { rangeFilterErrors, stayDateErrors } from './stay-dates.js';
import { entryLabel, formatDateRange, reclassificationSummary } from './stay-format.js';

const SORTS: Readonly<Record<ReservationSort, Record<string, SortOrder>>> = {
  checkIn: { checkIn: 1, checkOut: 1, _id: 1 },
  '-checkIn': { checkIn: -1, checkOut: -1, _id: -1 },
  createdAt: { createdAt: 1, _id: 1 },
  '-createdAt': { createdAt: -1, _id: -1 },
};

/** Reservations and blocks: listing, manual entry and the edit rules for imported entries. */
@Injectable()
export class ReservationsService {
  constructor(
    @InjectModel(Reservation.name) private readonly reservations: Model<Reservation>,
    private readonly properties: PropertiesService,
    private readonly conflicts: ConflictsService,
    private readonly echoes: EchoLookupService,
    private readonly activity: ActivityService,
    private readonly events: EventBus,
    private readonly clock: Clock,
  ) {}

  async list(
    tenant: TenantContext,
    query: ReservationListQueryDto,
  ): Promise<Paginated<ReservationDto>> {
    const rangeErrors = rangeFilterErrors(query.from, query.to);
    if (rangeErrors.length) throw AppException.validation(rangeErrors);
    const window = pageWindow(query);
    const pattern = query.search ? new RegExp(escapeRegex(query.search), 'i') : null;
    const search = pattern
      ? { $or: [{ guestName: pattern }, { externalRef: pattern }, { notes: pattern }] }
      : {};
    const filter = scoped(tenant, {
      ...(query.propertyId ? { propertyId: toObjectId(query.propertyId) } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.kind ? { kind: query.kind } : {}),
      ...(query.source ? { source: query.source } : {}),
      ...(query.channel ? { channel: query.channel } : {}),
      ...(query.to ? { checkIn: { $lt: query.to } } : {}),
      ...(query.from ? { checkOut: { $gt: query.from } } : {}),
      ...search,
    });
    const [records, total] = await Promise.all([
      this.reservations
        .find(filter)
        .sort(SORTS[query.sort ?? 'checkIn'])
        .skip(window.skip)
        .limit(window.pageSize)
        .lean<ReservationRecord[]>(),
      this.reservations.countDocuments(filter),
    ]);
    return toPage(await this.present(tenant.organizationObjectId, records), total, window);
  }

  async get(tenant: TenantContext, reservationId: string): Promise<ReservationDto> {
    return this.presentOne(tenant, await this.requireRecord(tenant, reservationId));
  }

  /** Records a manual reservation or block; conflicts are up to date when this returns. */
  async create(tenant: TenantContext, dto: CreateReservationDto): Promise<ReservationDto> {
    const property = await this.properties.requireActiveRecord(tenant, dto.propertyId);
    const dateErrors = stayDateErrors(dto.checkIn, dto.checkOut);
    if (dateErrors.length) throw AppException.validation(dateErrors);
    const isBlock = dto.kind === 'block';
    const created = await this.reservations.create({
      organizationId: tenant.organizationObjectId,
      propertyId: property._id,
      kind: dto.kind,
      status: dto.status ?? 'confirmed',
      source: 'manual',
      channel: isBlock ? null : dto.channel,
      checkIn: dto.checkIn,
      checkOut: dto.checkOut,
      nights: nightsBetween(dto.checkIn, dto.checkOut),
      guestName: dto.guestName ?? null,
      guestCount: dto.guestCount ?? null,
      externalRef: dto.externalRef ?? null,
      notes: dto.notes ?? null,
      blockReason: isBlock ? (dto.blockReason ?? 'other') : null,
      createdBy: { id: toObjectId(tenant.userId), name: tenant.userName },
    });
    const reservation = created.toObject<ReservationRecord>();
    await this.recordActivity(tenant, 'reservation.created', reservation, property, 'added');
    await this.publishChange(tenant, reservation);
    return this.presentOne(tenant, reservation);
  }

  async update(
    tenant: TenantContext,
    reservationId: string,
    dto: UpdateReservationDto,
  ): Promise<ReservationDto> {
    const current = await this.requireRecord(tenant, reservationId);
    const plan = planReservationUpdate(current, dto);
    if (!plan.ok) throw AppException.validation(plan.errors, plan.detail);
    if (!Object.keys(plan.changes).length) return this.presentOne(tenant, current);

    const updated = await this.reservations
      .findOneAndUpdate(
        scoped(tenant, { _id: current._id }),
        { $set: plan.changes },
        { returnDocument: 'after', runValidators: true },
      )
      .lean<ReservationRecord>();
    if (!updated) throw AppException.notFound('Reservation');
    if (isImported(current) && plan.changes.kind !== undefined) {
      await this.recordReclassification(tenant, current, plan.changes.kind);
    } else {
      await this.recordActivity(tenant, 'reservation.updated', updated, null, 'updated');
    }
    // Conflicts, night counts and export feeds follow the kind and dates of entries.
    if (plan.affectsAvailability) await this.publishChange(tenant, updated);
    return this.presentOne(tenant, updated);
  }

  /** Cancels a manual entry. Imported entries are cancelled on their platform. Idempotent. */
  async cancel(tenant: TenantContext, reservationId: string): Promise<ReservationDto> {
    const current = await this.requireManual(tenant, reservationId, 'Cancel');
    if (current.status === 'cancelled') return this.presentOne(tenant, current);
    const cancelled = await this.reservations
      .findOneAndUpdate(
        scoped(tenant, { _id: current._id, status: { $ne: 'cancelled' } }),
        {
          $set: {
            status: 'cancelled',
            cancellationReason: 'manual',
            cancelledAt: this.clock.now(),
          },
        },
        { returnDocument: 'after' },
      )
      .lean<ReservationRecord>();
    if (!cancelled) return this.get(tenant, reservationId);
    await this.recordActivity(tenant, 'reservation.cancelled', cancelled, null, 'cancelled');
    await this.publishChange(tenant, cancelled);
    return this.presentOne(tenant, cancelled);
  }

  /** Deletes a manual entry made by mistake. Imported entries cannot be deleted. */
  async remove(tenant: TenantContext, reservationId: string): Promise<void> {
    const current = await this.requireManual(tenant, reservationId, 'Delete');
    const { deletedCount } = await this.reservations.deleteOne(
      scoped(tenant, { _id: current._id }),
    );
    if (!deletedCount) return;
    await this.activity.byMember(tenant, {
      type: 'reservation.cancelled',
      summary: await this.summary(tenant, current, null, 'deleted'),
      propertyId: current.propertyId,
    });
    await this.publishChange(tenant, current);
  }

  /** Non-cancelled entries of these properties overlapping [from, to), ordered by property and date. */
  async activeInRange(
    organizationId: Types.ObjectId,
    propertyIds: readonly Types.ObjectId[],
    from: IsoDate,
    to: IsoDate,
  ): Promise<ReservationDto[]> {
    const records = await this.reservations
      .find({
        organizationId,
        propertyId: { $in: propertyIds },
        status: { $in: ['confirmed', 'tentative'] },
        checkIn: { $lt: to },
        checkOut: { $gt: from },
      })
      .sort({ propertyId: 1, checkIn: 1, _id: 1 })
      .lean<ReservationRecord[]>();
    return this.present(organizationId, records);
  }

  /** Maps records to API objects, filling `openConflictIds` and `echo` with batch queries. */
  async present(
    organizationId: Types.ObjectId,
    records: readonly ReservationRecord[],
  ): Promise<ReservationDto[]> {
    const [openConflicts, echoes] = await Promise.all([
      this.conflicts.openConflictIdsByReservation(
        organizationId,
        records.map((record) => record._id),
      ),
      this.echoes.echoIds(organizationId, records),
    ]);
    return records.map((record) => {
      const id = record._id.toHexString();
      return toReservationDto(record, openConflicts.get(id) ?? [], echoes.has(id));
    });
  }

  /* ------------------------------------------------------------------------ */

  private async presentOne(
    tenant: TenantContext,
    record: ReservationRecord,
  ): Promise<ReservationDto> {
    const [dto] = await this.present(tenant.organizationObjectId, [record]);
    return dto!;
  }

  private async requireRecord(
    tenant: TenantContext,
    reservationId: string,
  ): Promise<ReservationRecord> {
    const reservation = await this.reservations
      .findOne(scoped(tenant, { _id: toObjectId(reservationId) }))
      .lean<ReservationRecord>();
    if (!reservation) throw AppException.notFound('Reservation');
    return reservation;
  }

  private async requireManual(
    tenant: TenantContext,
    reservationId: string,
    action: 'Cancel' | 'Delete',
  ): Promise<ReservationRecord> {
    const reservation = await this.requireRecord(tenant, reservationId);
    if (isImported(reservation)) {
      const platform = importedFrom(reservation);
      throw AppException.conflict(
        `This entry was imported from ${platform}. ${action} it on ${platform}; the change reaches Stayledger with the next calendar sync.`,
      );
    }
    return reservation;
  }

  private async publishChange(tenant: TenantContext, reservation: ReservationRecord) {
    await this.events.publish('reservations.changed', {
      organizationId: tenant.organizationId,
      propertyIds: [reservation.propertyId.toHexString()],
      cause: 'manual',
    });
  }

  private async recordActivity(
    tenant: TenantContext,
    type: Extract<ActivityType, `reservation.${string}`>,
    reservation: ReservationRecord,
    property: PropertyRecord | null,
    verb: string,
  ): Promise<void> {
    await this.activity.byMember(tenant, {
      type,
      summary: await this.summary(tenant, reservation, property, verb),
      propertyId: reservation.propertyId,
      entity: { type: 'reservation', id: reservation._id },
    });
  }

  /** A member told us what an event of a date-only platform really is. */
  private async recordReclassification(
    tenant: TenantContext,
    before: ReservationRecord,
    kind: ReservationKind,
  ): Promise<void> {
    await this.activity.byMember(tenant, {
      type: 'reservation.updated',
      summary: reclassificationSummary(before, kind, await this.propertyName(tenant, before, null)),
      propertyId: before.propertyId,
      entity: { type: 'reservation', id: before._id },
    });
  }

  /** "Airbnb reservation at Canal 2B cancelled (12–14 Nov)". */
  private async summary(
    tenant: TenantContext,
    reservation: ReservationRecord,
    property: PropertyRecord | null,
    verb: string,
  ): Promise<string> {
    const name = await this.propertyName(tenant, reservation, property);
    const dates = formatDateRange(reservation.checkIn, reservation.checkOut);
    return `${entryLabel(reservation)} at ${name} ${verb} (${dates})`;
  }

  private async propertyName(
    tenant: TenantContext,
    reservation: ReservationRecord,
    property: PropertyRecord | null,
  ): Promise<string> {
    return (
      property?.name ??
      (await this.properties.findRecord(tenant.organizationObjectId, reservation.propertyId))
        ?.name ??
      'a property'
    );
  }
}
