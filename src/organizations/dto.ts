import { ApiProperty } from '@nestjs/swagger';
import {
  type AcceptInvitationRequest,
  type CreateInvitationRequest,
  type CreateOrganizationRequest,
  ORGANIZATION_NAME_MAX_LENGTH,
  ROLES,
  type Role,
  type UpdateMemberRequest,
  type UpdateOrganizationRequest,
} from '@stayledger/contracts';
import { IsEmail, IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { NormalizeEmail, Trim } from '../common/http/transforms.js';
import { IsCountryCode, IsTimeZone } from '../common/http/validators.js';

export class CreateOrganizationDto implements CreateOrganizationRequest {
  @Trim()
  @IsString()
  @Length(1, ORGANIZATION_NAME_MAX_LENGTH)
  name!: string;

  /** IANA time zone, e.g. Europe/London. */
  @IsTimeZone()
  timezone!: string;

  /** ISO 3166-1 alpha-2, e.g. GB. */
  @IsCountryCode()
  country!: string;
}

export class UpdateOrganizationDto implements UpdateOrganizationRequest {
  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, ORGANIZATION_NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @IsTimeZone()
  timezone?: string;

  @IsOptional()
  @IsCountryCode()
  country?: string;
}

export class UpdateMemberDto implements UpdateMemberRequest {
  @ApiProperty({ enum: ROLES })
  @IsIn(ROLES)
  role!: Role;
}

export class CreateInvitationDto implements CreateInvitationRequest {
  @NormalizeEmail()
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ enum: ROLES })
  @IsIn(ROLES)
  role!: Role;
}

export class AcceptInvitationDto implements AcceptInvitationRequest {
  @IsString()
  @Length(20, 128)
  token!: string;
}
