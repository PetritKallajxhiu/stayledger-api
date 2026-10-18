import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  BLOCK_REASONS,
  type BlockReason,
  type BookingChannel,
  type CalendarQuery,
  CHANNEL_KEYS,
  type CreateReservationRequest,
  GUEST_NAME_MAX_LENGTH,
  NOTES_MAX_LENGTH,
  RESERVATION_KINDS,
  RESERVATION_SORTS,
  RESERVATION_SOURCES,
  RESERVATION_STATUSES,
  type ReservationKind,
  type ReservationListQuery,
  type ReservationSort,
  type ReservationSource,
  type ReservationStatus,
  type UpdateReservationRequest,
} from '@stayledger/contracts';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PageQueryDto } from '../common/http/pagination.js';
import { CommaSeparated, Trim, TrimToNull } from '../common/http/transforms.js';
import { IsIsoDateOnly, OptionalNonNullable } from '../common/http/validators.js';

export const BOOKING_CHANNELS = [
  ...CHANNEL_KEYS,
  'direct',
] as const satisfies readonly BookingChannel[];

/** Statuses a member can set; cancelling has its own action. */
export const OPEN_STATUSES = ['confirmed', 'tentative'] as const;
type OpenStatus = (typeof OPEN_STATUSES)[number];

const STATUS_MESSAGE = 'Use confirmed or tentative. To cancel an entry, use the cancel action.';
const EXTERNAL_REF_MAX_LENGTH = 80;
const MAX_GUESTS = 100;

export class CreateReservationDto implements CreateReservationRequest {
  @IsMongoId({ message: 'Choose a property.' })
  propertyId!: string;

  @ApiProperty({ enum: RESERVATION_KINDS })
  @IsIn(RESERVATION_KINDS)
  kind!: ReservationKind;

  /** Required for reservations (`direct` or a platform); ignored for blocks. */
  @ApiPropertyOptional({ enum: BOOKING_CHANNELS })
  @ValidateIf(
    (dto: CreateReservationDto) => dto.kind === 'reservation' || dto.channel !== undefined,
  )
  @IsIn(BOOKING_CHANNELS, { message: 'Choose where the booking came from (direct or a platform).' })
  channel?: BookingChannel;

  /** First night, `YYYY-MM-DD` in the property's time zone. */
  @IsIsoDateOnly()
  checkIn!: string;

  /** Departure day (exclusive). */
  @IsIsoDateOnly()
  checkOut!: string;

  @ApiPropertyOptional({ enum: OPEN_STATUSES, default: 'confirmed' })
  @OptionalNonNullable()
  @IsIn(OPEN_STATUSES, { message: STATUS_MESSAGE })
  status?: OpenStatus;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(GUEST_NAME_MAX_LENGTH)
  guestName?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_GUESTS)
  guestCount?: number | null;

  /** Platform confirmation code or your own reference. */
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(EXTERNAL_REF_MAX_LENGTH)
  externalRef?: string | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(NOTES_MAX_LENGTH)
  notes?: string | null;

  /** Blocks only; defaults to `other`. */
  @ApiPropertyOptional({ enum: BLOCK_REASONS })
  @IsOptional()
  @IsIn(BLOCK_REASONS)
  blockReason?: BlockReason | null;
}

/**
 * Manual entries accept every field. Imported entries only accept guestName,
 * guestCount and notes, plus `kind` for date-only platforms; other fields are
 * rejected by the service.
 */
export class UpdateReservationDto implements UpdateReservationRequest {
  /**
   * Manual entries: turn a reservation into a block or back (a reservation
   * needs a channel). Imported entries from date-only platforms (Booking.com,
   * Agoda, …): mark a closure as a block or a block as a booking; syncs keep
   * the choice.
   */
  @ApiPropertyOptional({ enum: RESERVATION_KINDS })
  @OptionalNonNullable()
  @IsIn(RESERVATION_KINDS, { message: 'Choose reservation or block.' })
  kind?: ReservationKind;

  @ApiPropertyOptional({ enum: BOOKING_CHANNELS })
  @OptionalNonNullable()
  @IsIn(BOOKING_CHANNELS, { message: 'Choose where the booking came from (direct or a platform).' })
  channel?: BookingChannel;

  @OptionalNonNullable()
  @IsIsoDateOnly()
  checkIn?: string;

  @OptionalNonNullable()
  @IsIsoDateOnly()
  checkOut?: string;

  @ApiPropertyOptional({ enum: OPEN_STATUSES })
  @OptionalNonNullable()
  @IsIn(OPEN_STATUSES, { message: STATUS_MESSAGE })
  status?: OpenStatus;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(GUEST_NAME_MAX_LENGTH)
  guestName?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_GUESTS)
  guestCount?: number | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(EXTERNAL_REF_MAX_LENGTH)
  externalRef?: string | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(NOTES_MAX_LENGTH)
  notes?: string | null;

  @ApiPropertyOptional({ enum: BLOCK_REASONS })
  @IsOptional()
  @IsIn(BLOCK_REASONS)
  blockReason?: BlockReason | null;
}

export class ReservationListQueryDto extends PageQueryDto implements ReservationListQuery {
  @IsOptional()
  @IsMongoId()
  propertyId?: string;

  @ApiPropertyOptional({ enum: RESERVATION_STATUSES })
  @IsOptional()
  @IsIn(RESERVATION_STATUSES)
  status?: ReservationStatus;

  @ApiPropertyOptional({ enum: RESERVATION_KINDS })
  @IsOptional()
  @IsIn(RESERVATION_KINDS)
  kind?: ReservationKind;

  @ApiPropertyOptional({ enum: RESERVATION_SOURCES })
  @IsOptional()
  @IsIn(RESERVATION_SOURCES)
  source?: ReservationSource;

  @ApiPropertyOptional({ enum: BOOKING_CHANNELS })
  @IsOptional()
  @IsIn(BOOKING_CHANNELS)
  channel?: BookingChannel;

  /** Stays that overlap [from, to). */
  @IsOptional()
  @IsIsoDateOnly()
  from?: string;

  @IsOptional()
  @IsIsoDateOnly()
  to?: string;

  /** Matches guest name, external reference and notes. */
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: RESERVATION_SORTS, default: 'checkIn' })
  @IsOptional()
  @IsIn(RESERVATION_SORTS)
  sort?: ReservationSort;
}

export class CalendarQueryDto implements CalendarQuery {
  @IsIsoDateOnly()
  from!: string;

  /** Exclusive; at most 120 days after `from`. */
  @IsIsoDateOnly()
  to!: string;

  /** Comma-separated property ids; all active properties when omitted. */
  @ApiPropertyOptional({
    type: String,
    example: '64b7f0c2a1b2c3d4e5f60718,64b7f0c2a1b2c3d4e5f60719',
  })
  @IsOptional()
  @CommaSeparated()
  @IsArray()
  @ArrayMaxSize(200)
  @IsMongoId({ each: true, message: 'Use valid property ids.' })
  propertyIds?: string[];
}
