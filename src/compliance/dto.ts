import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  JURISDICTION_CODES,
  type JurisdictionCode,
  type UpdatePropertyComplianceRequest,
} from '@stayledger/contracts';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { TrimToNull } from '../common/http/transforms.js';
import { OptionalNonNullable } from '../common/http/validators.js';

export class ComplianceYearQueryDto {
  /** Calendar year; defaults to the current year. */
  @ApiPropertyOptional({ minimum: 2000, maximum: 2100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year?: number;
}

export class UpdatePropertyComplianceDto implements UpdatePropertyComplianceRequest {
  /** Rule to track the property against; `null` stops tracking but keeps the settings. */
  @ApiProperty({ enum: JURISDICTION_CODES, nullable: true })
  @ValidateIf((_object, value) => value !== null)
  @IsIn(JURISDICTION_CODES, { message: 'Choose one of the supported rules, or null to stop.' })
  jurisdiction!: JurisdictionCode | null;

  /** Annual night cap replacing the rule's default. Required for `custom`. */
  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 1, maximum: 366 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(366)
  capOverride?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 64 })
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(64)
  registrationNumber?: string | null;

  /** Nights let earlier this year (property time zone), before tracking here. */
  @ApiPropertyOptional({ minimum: 0, maximum: 366 })
  @OptionalNonNullable()
  @IsInt()
  @Min(0)
  @Max(366)
  priorNights?: number;

  @ApiPropertyOptional()
  @OptionalNonNullable()
  @IsBoolean()
  enforceInExportFeeds?: boolean;

  /** Safety margin in nights before the cap at which enforcement starts. */
  @ApiPropertyOptional({ minimum: 0, maximum: 30 })
  @OptionalNonNullable()
  @IsInt()
  @Min(0)
  @Max(30)
  bufferNights?: number;
}
