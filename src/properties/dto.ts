import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  type CreatePropertyRequest,
  PROPERTY_NAME_MAX_LENGTH,
  PROPERTY_SORTS,
  PROPERTY_STATUSES,
  type PropertyListQuery,
  type PropertySort,
  type PropertyStatus,
  UNIT_TYPES,
  type UnitType,
  type UpdatePropertyRequest,
} from '@stayledger/contracts';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PageQueryDto } from '../common/http/pagination.js';
import { Trim, TrimToNull } from '../common/http/transforms.js';
import { IsCountryCode, IsTimeZone, OptionalNonNullable } from '../common/http/validators.js';

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

const UppercaseString = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  );

export class PropertyAddressDto {
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(200)
  line1?: string | null;

  @Trim()
  @IsString()
  @Length(1, 120, { message: 'Enter the city.' })
  city!: string;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(120)
  region?: string | null;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(20)
  postalCode?: string | null;

  /** ISO 3166-1 alpha-2, e.g. NL. */
  @IsCountryCode()
  country!: string;
}

export class CreatePropertyDto implements CreatePropertyRequest {
  @Trim()
  @IsString()
  @Length(1, PROPERTY_NAME_MAX_LENGTH, { message: 'Enter a name for the property.' })
  name!: string;

  /** Short internal name shown in dense views, e.g. "Canal 2B". */
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(40)
  nickname?: string | null;

  @IsObject({ message: 'Enter the property address.' })
  @ValidateNested()
  @Type(() => PropertyAddressDto)
  address!: PropertyAddressDto;

  /** IANA time zone; stay dates are interpreted in this zone. */
  @IsTimeZone()
  timezone!: string;

  @ApiProperty({ enum: UNIT_TYPES })
  @IsIn(UNIT_TYPES)
  unitType!: UnitType;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  bedrooms?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  maxGuests?: number | null;

  /** Calendar colour as `#RRGGBB`; defaults to the next unused palette colour. */
  @OptionalNonNullable()
  @UppercaseString()
  @Matches(HEX_COLOR, { message: 'Use a colour in #RRGGBB format.' })
  color?: string;
}

export class UpdatePropertyDto implements UpdatePropertyRequest {
  @OptionalNonNullable()
  @Trim()
  @IsString()
  @Length(1, PROPERTY_NAME_MAX_LENGTH, { message: 'Enter a name for the property.' })
  name?: string;

  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(40)
  nickname?: string | null;

  /** Replaces the whole address. */
  @OptionalNonNullable()
  @IsObject({ message: 'Enter the property address.' })
  @ValidateNested()
  @Type(() => PropertyAddressDto)
  address?: PropertyAddressDto;

  @OptionalNonNullable()
  @IsTimeZone()
  timezone?: string;

  @ApiPropertyOptional({ enum: UNIT_TYPES })
  @OptionalNonNullable()
  @IsIn(UNIT_TYPES)
  unitType?: UnitType;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  bedrooms?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  maxGuests?: number | null;

  @OptionalNonNullable()
  @UppercaseString()
  @Matches(HEX_COLOR, { message: 'Use a colour in #RRGGBB format.' })
  color?: string;
}

export class PropertyListQueryDto extends PageQueryDto implements PropertyListQuery {
  /** Matches name, nickname and city. */
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: PROPERTY_STATUSES, default: 'active' })
  @IsOptional()
  @IsIn(PROPERTY_STATUSES)
  status?: PropertyStatus;

  @ApiPropertyOptional({ enum: PROPERTY_SORTS, default: 'name' })
  @IsOptional()
  @IsIn(PROPERTY_SORTS)
  sort?: PropertySort;
}
