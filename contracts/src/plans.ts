import type { IsoDateTime } from './common.js';

/**
 * Provisional pricing. There is no payment provider yet: these values drive
 * the public pricing page and server-side entitlement checks only.
 * See docs/architecture/billing.md for where a billing provider plugs in.
 */
export const PLAN_TIERS = ['trial', 'free', 'host', 'pro'] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

export interface PlanEntitlements {
  /** `null` means unlimited. */
  maxProperties: number | null;
  maxMembers: number | null;
  complianceTracking: boolean;
  /** Export feeds can block the rest of the year once a night cap is reached. */
  limitEnforcement: boolean;
  /** Lower bound for how often each calendar feed is polled. */
  minSyncIntervalMinutes: number;
}

export interface PlanDefinition {
  tier: PlanTier;
  name: string;
  tagline: string;
  /** Monthly price per active property in EUR, `null` when not sold (trial) or free. */
  pricePerPropertyEur: number | null;
  /** Shown on the pricing page. */
  publiclyListed: boolean;
  entitlements: PlanEntitlements;
  highlights: string[];
}

export const TRIAL_DAYS = 30;

export const PLANS: Readonly<Record<PlanTier, PlanDefinition>> = {
  trial: {
    tier: 'trial',
    name: 'Trial',
    tagline: 'Everything in Pro for 30 days.',
    pricePerPropertyEur: null,
    publiclyListed: false,
    entitlements: {
      maxProperties: 25,
      maxMembers: 10,
      complianceTracking: true,
      limitEnforcement: true,
      minSyncIntervalMinutes: 10,
    },
    highlights: [],
  },
  free: {
    tier: 'free',
    name: 'Free',
    tagline: 'One home, every platform, one calendar.',
    pricePerPropertyEur: 0,
    publiclyListed: true,
    entitlements: {
      maxProperties: 1,
      maxMembers: 1,
      complianceTracking: false,
      limitEnforcement: false,
      minSyncIntervalMinutes: 30,
    },
    highlights: [
      '1 property',
      'Unlimited calendar connections',
      'Double-booking and feed-failure alerts',
      'Hub export feeds',
    ],
  },
  host: {
    tier: 'host',
    name: 'Host',
    tagline: 'For hosts juggling a handful of listings.',
    pricePerPropertyEur: 6,
    publiclyListed: true,
    entitlements: {
      maxProperties: 10,
      maxMembers: 3,
      complianceTracking: true,
      limitEnforcement: false,
      minSyncIntervalMinutes: 15,
    },
    highlights: [
      'Up to 10 properties',
      'Night-cap and registration tracking',
      'Up to 3 team members',
      'Sync every 15 minutes',
    ],
  },
  pro: {
    tier: 'pro',
    name: 'Pro',
    tagline: 'For small property managers and co-hosts.',
    pricePerPropertyEur: 10,
    publiclyListed: true,
    entitlements: {
      maxProperties: null,
      maxMembers: null,
      complianceTracking: true,
      limitEnforcement: true,
      minSyncIntervalMinutes: 10,
    },
    highlights: [
      'Unlimited properties',
      'Roles for co-hosts, owners and accountants',
      'Limit enforcement in export feeds',
      'Sync every 10 minutes',
    ],
  },
};

export interface PlanSummary {
  tier: PlanTier;
  name: string;
  trialEndsAt: IsoDateTime | null;
  entitlements: PlanEntitlements;
  usage: {
    properties: number;
    members: number;
  };
}
