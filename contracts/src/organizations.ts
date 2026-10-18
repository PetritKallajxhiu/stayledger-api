import type { Id, IsoDateTime } from './common.js';
import type { PlanSummary } from './plans.js';
import type { Role } from './roles.js';

export const ORGANIZATION_NAME_MAX_LENGTH = 80;

export interface Organization {
  id: Id;
  name: string;
  slug: string;
  /** IANA time zone used for dashboards and as the default for new properties. */
  timezone: string;
  /** ISO 3166-1 alpha-2 country code. */
  country: string;
  plan: PlanSummary;
  /** Present when the workspace contains generated demo data. */
  hasDemoData: boolean;
  createdAt: IsoDateTime;
}

export interface CreateOrganizationRequest {
  name: string;
  timezone: string;
  country: string;
}

export interface UpdateOrganizationRequest {
  name?: string;
  timezone?: string;
  country?: string;
}

export interface Member {
  /** Membership id. */
  id: Id;
  userId: Id;
  name: string;
  email: string;
  role: Role;
  emailVerified: boolean;
  joinedAt: IsoDateTime;
  isCurrentUser: boolean;
}

export interface UpdateMemberRequest {
  role: Role;
}

export const INVITATION_STATUSES = ['pending', 'accepted', 'revoked', 'expired'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export const INVITATION_TTL_DAYS = 7;

export interface Invitation {
  id: Id;
  email: string;
  role: Role;
  status: InvitationStatus;
  invitedBy: { id: Id; name: string };
  createdAt: IsoDateTime;
  expiresAt: IsoDateTime;
}

export interface CreateInvitationRequest {
  email: string;
  role: Role;
}

/** Public preview shown on the invitation landing page (`GET /invitations/:token`). */
export interface InvitationPreview {
  organizationName: string;
  inviterName: string;
  email: string;
  role: Role;
  expiresAt: IsoDateTime;
  /** True when an account already exists for the invited email. */
  accountExists: boolean;
}

export interface AcceptInvitationRequest {
  token: string;
}

export const ONBOARDING_STEPS = ['property', 'channel', 'export', 'compliance', 'team'] as const;
export type OnboardingStepKey = (typeof ONBOARDING_STEPS)[number];

export interface OnboardingStatus {
  steps: { key: OnboardingStepKey; done: boolean }[];
  /** True once the first three essential steps are done. */
  essentialsComplete: boolean;
}
