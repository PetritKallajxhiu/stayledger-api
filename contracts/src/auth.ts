import type { Id, IsoDateTime } from './common.js';
import type { Role } from './roles.js';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
export const NAME_MAX_LENGTH = 80;

/** Cookie names shared by the API and the web app. */
export const SESSION_COOKIE = 'sl_session';
export const XSRF_COOKIE = 'XSRF-TOKEN';
export const XSRF_HEADER = 'X-XSRF-TOKEN';

export interface SignUpRequest {
  name: string;
  email: string;
  password: string;
}

export interface SignInRequest {
  email: string;
  password: string;
}

/**
 * Confirms an address: the emailed link's token together with the password
 * chosen at sign-up, so the link alone cannot activate an account.
 */
export interface VerifyEmailRequest {
  token: string;
  password: string;
}

export interface ResendVerificationRequest {
  email: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  password: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface UpdateProfileRequest {
  name?: string;
}

/** Generic acknowledgement for endpoints that must not reveal whether an account exists. */
export interface AcceptedResponse {
  message: string;
}

export interface SessionUser {
  id: Id;
  email: string;
  name: string;
  emailVerified: boolean;
  isPlatformAdmin: boolean;
  createdAt: IsoDateTime;
}

export interface MembershipSummary {
  organizationId: Id;
  organizationName: string;
  organizationSlug: string;
  role: Role;
}

/** Returned by `GET /auth/session`, sign-in and email verification. */
export interface AuthSession {
  user: SessionUser;
  memberships: MembershipSummary[];
}

export interface SessionInfo {
  id: Id;
  createdAt: IsoDateTime;
  lastSeenAt: IsoDateTime;
  expiresAt: IsoDateTime;
  /** Shortened user agent, e.g. "Chrome on macOS". */
  device: string;
  current: boolean;
}
