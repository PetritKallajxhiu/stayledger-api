import { ApiProperty } from '@nestjs/swagger';
import {
  CHANNEL_KEYS,
  type CreateExportFeedRequest,
  type ExportDestination,
  type ExportFeedListQuery,
  type UpdateExportFeedRequest,
} from '@stayledger/contracts';
import { IsBoolean, IsIn, IsMongoId, IsOptional } from 'class-validator';

export const EXPORT_DESTINATIONS: readonly ExportDestination[] = [...CHANNEL_KEYS, 'any'];

export class CreateExportFeedDto implements CreateExportFeedRequest {
  @IsMongoId()
  propertyId!: string;

  /** Platform that will import the feed; its own bookings are left out. */
  @ApiProperty({ enum: EXPORT_DESTINATIONS })
  @IsIn(EXPORT_DESTINATIONS)
  destination!: ExportDestination;

  /** Also publish blocked dates, not only reservations. Defaults to true. */
  @IsOptional()
  @IsBoolean()
  includeBlocks?: boolean;
}

export class UpdateExportFeedDto implements UpdateExportFeedRequest {
  @IsOptional()
  @IsBoolean()
  includeBlocks?: boolean;
}

export class ExportFeedListQueryDto implements ExportFeedListQuery {
  @IsOptional()
  @IsMongoId()
  propertyId?: string;
}
