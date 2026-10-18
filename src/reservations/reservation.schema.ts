import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  BLOCK_REASONS,
  type BlockReason,
  type BookingChannel,
  CANCELLATION_REASONS,
  type CancellationReason,
  CHANNEL_KEYS,
  GUEST_NAME_MAX_LENGTH,
  NOTES_MAX_LENGTH,
  RESERVATION_KINDS,
  RESERVATION_SOURCES,
  RESERVATION_STATUSES,
  type ReservationKind,
  type ReservationSource,
  type ReservationStatus,
} from '@stayledger/contracts';
import { Schema as MongooseSchema, type Types } from 'mongoose';
import { COLLECTIONS } from '../database/collections.js';
import { schemaOptions } from '../database/schema-options.js';

@Schema({ _id: false, versionKey: false })
export class ReservationAuthor {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  id!: Types.ObjectId;

  @Prop({ required: true })
  name!: string;
}

/**
 * A reservation or a block on a property. Stay dates are property-local
 * `YYYY-MM-DD` strings with an exclusive checkout, so range queries compare
 * strings and never shift across time zones.
 *
 * Imported entries (`source: 'ical'`) are identified by
 * (organizationId, connectionId, externalUid) and are only ever changed by
 * the sync engine, apart from the enrichment fields guestName, guestCount and
 * notes, and the kind of entries from date-only platforms (see
 * `classifiedByMember`).
 */
@Schema(schemaOptions(COLLECTIONS.reservations))
export class Reservation {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  organizationId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  propertyId!: Types.ObjectId;

  @Prop({ type: String, enum: RESERVATION_KINDS, required: true })
  kind!: ReservationKind;

  @Prop({ type: String, enum: RESERVATION_STATUSES, required: true })
  status!: ReservationStatus;

  @Prop({ type: String, enum: RESERVATION_SOURCES, required: true })
  source!: ReservationSource;

  @Prop({ type: String, enum: [...CHANNEL_KEYS, 'direct'], default: null })
  channel!: BookingChannel | null;

  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  checkIn!: string;

  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  checkOut!: string;

  @Prop({ required: true, min: 1 })
  nights!: number;

  @Prop({ type: String, default: null, trim: true, maxlength: GUEST_NAME_MAX_LENGTH })
  guestName!: string | null;

  @Prop({ type: Number, default: null, min: 1, max: 100 })
  guestCount!: number | null;

  @Prop({ type: String, default: null, trim: true, maxlength: 80 })
  externalRef!: string | null;

  /** Event title as published by the platform (imported entries). */
  @Prop({ type: String, default: null, maxlength: 200 })
  feedSummary!: string | null;

  @Prop({ type: String, default: null, maxlength: NOTES_MAX_LENGTH })
  notes!: string | null;

  @Prop({ type: String, enum: BLOCK_REASONS, default: null })
  blockReason!: BlockReason | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, default: null })
  connectionId!: Types.ObjectId | null;

  /** iCal UID (imported entries). */
  @Prop({ type: String, default: null, maxlength: 512 })
  externalUid!: string | null;

  @Prop({ type: Date, default: null })
  cancelledAt!: Date | null;

  @Prop({ type: String, enum: CANCELLATION_REASONS, default: null })
  cancellationReason!: CancellationReason | null;

  @Prop({ type: Date, default: null })
  firstSeenAt!: Date | null;

  @Prop({ type: Date, default: null })
  lastSeenAt!: Date | null;

  /** Consecutive successful fetches in which this imported entry was absent. */
  @Prop({ default: 0 })
  missingCount!: number;

  /**
   * A member reclassified this imported entry (date-only platforms only):
   * syncs keep its kind and block reason and only update dates and status.
   */
  @Prop({ default: false })
  classifiedByMember!: boolean;

  /**
   * A platform's copy of the night-cap limit block our export feeds publish,
   * recognised when it was first imported. Always an echo: never a stay, a
   * conflict or a night counted. Never cleared automatically.
   */
  @Prop({ default: false })
  limitEcho!: boolean;

  @Prop({ default: false })
  isDemo!: boolean;

  /** Member who created a manual entry. */
  @Prop({ type: SchemaFactory.createForClass(ReservationAuthor), default: null })
  createdBy!: ReservationAuthor | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type ReservationRecord = Reservation & { _id: Types.ObjectId };

export const ReservationSchema = SchemaFactory.createForClass(Reservation);
ReservationSchema.index(
  { organizationId: 1, connectionId: 1, externalUid: 1 },
  { unique: true, partialFilterExpression: { externalUid: { $type: 'string' } } },
);
ReservationSchema.index({ organizationId: 1, propertyId: 1, checkIn: 1 });
ReservationSchema.index({ organizationId: 1, checkIn: 1 });
ReservationSchema.index({ organizationId: 1, status: 1, checkOut: 1 });
