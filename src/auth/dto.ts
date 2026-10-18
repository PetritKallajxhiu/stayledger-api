import {
  type ChangePasswordRequest,
  type ForgotPasswordRequest,
  NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  type ResendVerificationRequest,
  type ResetPasswordRequest,
  type SignInRequest,
  type SignUpRequest,
  type UpdateProfileRequest,
  type VerifyEmailRequest,
} from '@stayledger/contracts';
import { IsEmail, IsNotEmpty, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { NormalizeEmail, Trim } from '../common/http/transforms.js';

const PASSWORD_MESSAGE = `Use between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters.`;

export class SignUpDto implements SignUpRequest {
  /** Display name, e.g. "Alex Morgan". */
  @Trim()
  @IsString()
  @Length(1, NAME_MAX_LENGTH)
  name!: string;

  @NormalizeEmail()
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(254)
  email!: string;

  @IsString()
  @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, { message: PASSWORD_MESSAGE })
  password!: string;
}

export class SignInDto implements SignInRequest {
  @NormalizeEmail()
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(254)
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;
}

export class VerifyEmailDto implements VerifyEmailRequest {
  @IsString()
  @Length(20, 128)
  token!: string;

  /** The password chosen at sign-up. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;
}

export class EmailDto implements ResendVerificationRequest, ForgotPasswordRequest {
  @NormalizeEmail()
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(254)
  email!: string;
}

export class ResetPasswordDto implements ResetPasswordRequest {
  @IsString()
  @Length(20, 128)
  token!: string;

  @IsString()
  @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, { message: PASSWORD_MESSAGE })
  password!: string;
}

export class ChangePasswordDto implements ChangePasswordRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  currentPassword!: string;

  @IsString()
  @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, { message: PASSWORD_MESSAGE })
  newPassword!: string;
}

export class UpdateProfileDto implements UpdateProfileRequest {
  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, NAME_MAX_LENGTH)
  name?: string;
}
