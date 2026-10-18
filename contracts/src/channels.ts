import type { Id, IsoDate, IsoDateTime, PageQuery } from './common.js';

/* -------------------------------------------------------------------------- */
/*  Channel catalog                                                           */
/* -------------------------------------------------------------------------- */

export const CHANNEL_KEYS = [
  'airbnb',
  'booking_com',
  'vrbo',
  'agoda',
  'expedia',
  'holidu',
  'hipcamp',
  'plum_guide',
  'glamping_hub',
  'other',
] as const;
export type ChannelKey = (typeof CHANNEL_KEYS)[number];

/** Where a reservation came from commercially. `direct` = booked outside any platform. */
export type BookingChannel = ChannelKey | 'direct';

export type ApiAvailability = 'not_available' | 'requires_approval' | 'planned' | 'available';

export interface ChannelDefinition {
  key: ChannelKey;
  name: string;
  /** Calendar bar colour; chosen for contrast, not brand reproduction. */
  color: string;
  ical: {
    /** We can read this platform's calendar export. */
    importFromChannel: boolean;
    /** The platform can import a calendar URL we publish. */
    importIntoChannel: boolean;
    /** Where the host finds the export link inside the platform. */
    exportLinkLocation: string;
    /** Where the host pastes our export link inside the platform. */
    importLocation: string | null;
    /** What the platform includes in its feed, as far as verified. */
    feedContents: string;
    /** How often the platform reads calendars it imports. */
    refreshNote: string;
    /** Eligibility limits that silently disable iCal for some hosts. */
    caveats: string[];
  };
  api: {
    status: ApiAvailability;
    note: string;
  };
}

export const CHANNEL_CATALOG: Readonly<Record<ChannelKey, ChannelDefinition>> = {
  airbnb: {
    key: 'airbnb',
    name: 'Airbnb',
    color: '#E0565B',
    ical: {
      importFromChannel: true,
      importIntoChannel: true,
      exportLinkLocation:
        'Calendar → select listing → Availability → Connect calendars → Connect to another website → copy the Airbnb calendar link.',
      importLocation:
        'Calendar → select listing → Availability → Connect calendars → Connect to another website → paste the link (it must end in .ics).',
      feedContents:
        'Bookings appear as "Reserved" with the reservation link and the last 4 digits of the guest phone number; blocked nights appear separately. No guest names or prices. Future dates only, about 12 months ahead.',
      refreshNote:
        'Airbnb refreshes imported calendars about every 3 hours. Manual refreshes are rate-limited.',
      caveats: [
        'Airbnb Luxe listings do not support calendar sync.',
        'Pending booking requests and abandoned checkouts can briefly appear as blocked nights.',
      ],
    },
    api: {
      status: 'not_available',
      note: 'Airbnb’s API is limited to invited software partners and is not open to new applicants.',
    },
  },
  booking_com: {
    key: 'booking_com',
    name: 'Booking.com',
    color: '#2F6FDB',
    ical: {
      importFromChannel: true,
      importIntoChannel: true,
      exportLinkLocation:
        'Extranet → Rates & Availability → Sync calendars → export link. Choose “booked and closed dates” so manual closures are included.',
      importLocation: 'Extranet → Rates & Availability → Sync calendars → Add calendar connection.',
      feedContents: 'Unavailable date ranges only. No guest details or booking references.',
      refreshNote:
        'Booking.com says calendar sync is not real time; third parties report roughly every 2 hours.',
      caveats: [
        'Only available for properties with up to 20 room types and one unit per room type.',
        'Hidden once a channel manager or connectivity provider is connected.',
        'Some hosts report Booking.com rejecting calendar links that are not hosted by another booking platform. Test the connection after adding it.',
      ],
    },
    api: {
      status: 'not_available',
      note: 'Booking.com has paused onboarding of new connectivity providers and does not accept direct API connections from properties.',
    },
  },
  vrbo: {
    key: 'vrbo',
    name: 'Vrbo',
    color: '#1F3A93',
    ical: {
      importFromChannel: true,
      importIntoChannel: true,
      exportLinkLocation:
        'Calendar → Settings → Availability → Connect calendars → Export calendar. Leave tentative bookings off.',
      importLocation:
        'Calendar → Settings → Availability → Connect calendars → Import (up to 5 calendars per property).',
      feedContents: 'Reserved and tentative date ranges. Guest names are not reliably included.',
      refreshNote: 'Vrbo’s app refreshes imported calendars about every 30 minutes.',
      caveats: [
        'Only listings managed in the Vrbo dashboard can sync calendars; listings managed by another software provider cannot.',
        'FeWo-direkt uses the same calendar tools.',
      ],
    },
    api: {
      status: 'requires_approval',
      note: 'Vrbo connectivity is limited to approved software partners; there is no public application route.',
    },
  },
  agoda: {
    key: 'agoda',
    name: 'Agoda',
    color: '#7A4FD1',
    ical: {
      importFromChannel: true,
      importIntoChannel: true,
      exportLinkLocation: 'Partner portal → Calendar → Calendar connections → copy the Agoda link.',
      importLocation:
        'Partner portal → Calendar → Calendar connections → Other website link → Import.',
      feedContents: 'Unavailable date ranges.',
      refreshNote: 'Agoda refreshes connected calendars several times a day.',
      caveats: ['Only works for room types with exactly one unit.'],
    },
    api: {
      status: 'requires_approval',
      note: 'Agoda’s supply APIs require partner onboarding with no published timeline.',
    },
  },
  expedia: {
    key: 'expedia',
    name: 'Expedia',
    color: '#C7A008',
    ical: {
      importFromChannel: true,
      importIntoChannel: true,
      exportLinkLocation:
        'Partner Central → Rooms and rates → Connect calendars (availability varies; some hosts must request the link from their account manager).',
      importLocation:
        'Partner Central → Rooms and rates → Manage connected calendars (unverified).',
      feedContents: 'Unavailable date ranges per room type.',
      refreshNote: 'Not documented by Expedia.',
      caveats: ['Whole homes are usually listed through Vrbo instead of Expedia Partner Central.'],
    },
    api: {
      status: 'requires_approval',
      note: 'Expedia Group connectivity is limited to approved software providers.',
    },
  },
  holidu: {
    key: 'holidu',
    name: 'Holidu',
    color: '#E07B39',
    ical: {
      importFromChannel: true,
      importIntoChannel: true,
      exportLinkLocation: 'Configuration → iCal & Synchronisation → export link.',
      importLocation: 'Configuration → iCal & Synchronisation → add calendar.',
      feedContents: 'Unavailable date ranges.',
      refreshNote: 'Holidu offers a manual refresh button; automatic interval not documented.',
      caveats: [],
    },
    api: { status: 'not_available', note: 'No public API for hosts or software providers.' },
  },
  hipcamp: {
    key: 'hipcamp',
    name: 'Hipcamp',
    color: '#3E8E5E',
    ical: {
      importFromChannel: true,
      importIntoChannel: true,
      exportLinkLocation: 'External calendars page (desktop browser) → export link for each unit.',
      importLocation: 'External calendars page (desktop browser) → import link for each unit.',
      feedContents: 'Unavailable date ranges per unit.',
      refreshNote: 'Hipcamp re-checks your calendar right before accepting a new booking.',
      caveats: ['Only live listings can sync; activation can take a few hours.'],
    },
    api: { status: 'requires_approval', note: 'API integrations exist only with listed partners.' },
  },
  plum_guide: {
    key: 'plum_guide',
    name: 'Plum Guide',
    color: '#8A5A44',
    ical: {
      importFromChannel: true,
      importIntoChannel: true,
      exportLinkLocation: 'Listings → Edit home details → Calendar → Export calendar.',
      importLocation: 'Listings → Edit home details → Calendar → Import calendar.',
      feedContents: 'Unavailable date ranges.',
      refreshNote: 'Not documented.',
      caveats: ['Plum Guide requires automated sync with every platform the home is listed on.'],
    },
    api: { status: 'not_available', note: 'No public API.' },
  },
  glamping_hub: {
    key: 'glamping_hub',
    name: 'Glamping Hub',
    color: '#5C7F2E',
    ical: {
      importFromChannel: true,
      importIntoChannel: true,
      exportLinkLocation: 'Dashboard → Calendar syncing tab → export link.',
      importLocation: 'Dashboard → Calendar syncing tab → add calendar.',
      feedContents: 'Unavailable date ranges.',
      refreshNote: 'Reported to refresh about six times a day.',
      caveats: [],
    },
    api: { status: 'not_available', note: 'No public API.' },
  },
  other: {
    key: 'other',
    name: 'Other calendar',
    color: '#6B7280',
    ical: {
      importFromChannel: true,
      importIntoChannel: true,
      exportLinkLocation: 'Any platform or calendar that publishes an iCal (.ics) link.',
      importLocation: 'Any platform that can subscribe to an iCal link.',
      feedContents: 'Depends on the platform.',
      refreshNote: 'Depends on the platform.',
      caveats: [],
    },
    api: { status: 'not_available', note: 'Generic iCal connection.' },
  },
};

export const DIRECT_CHANNEL = { key: 'direct' as const, name: 'Direct', color: '#0F766E' };

export function channelName(channel: BookingChannel): string {
  return channel === 'direct' ? DIRECT_CHANNEL.name : CHANNEL_CATALOG[channel].name;
}

/* -------------------------------------------------------------------------- */
/*  Integration providers (how data gets in)                                  */
/* -------------------------------------------------------------------------- */

export const INTEGRATION_PROVIDER_KEYS = [
  'ical',
  'manual',
  'csv_import',
  'hostaway',
  'channex',
  'airbnb_api',
  'booking_api',
  'vrbo_api',
] as const;
export type IntegrationProviderKey = (typeof INTEGRATION_PROVIDER_KEYS)[number];

export interface IntegrationProviderDefinition {
  key: IntegrationProviderKey;
  name: string;
  status: ApiAvailability;
  summary: string;
  capabilities: string[];
  limitations: string[];
}

export const INTEGRATION_PROVIDERS: readonly IntegrationProviderDefinition[] = [
  {
    key: 'ical',
    name: 'iCal calendar sync',
    status: 'available',
    summary: 'Read each platform’s calendar export and publish one hub calendar per platform.',
    capabilities: [
      'Import reservations and blocked dates from Airbnb, Booking.com, Vrbo, Agoda and any iCal link',
      'Publish export feeds that block dates booked elsewhere',
      'Feed health monitoring and sync history',
    ],
    limitations: [
      'Platforms decide how often they read our feed (Airbnb: about every 3 hours), so double bookings can still happen inside that window.',
      'Feeds carry dates only: no prices, guest counts or messages.',
    ],
  },
  {
    key: 'manual',
    name: 'Manual entries',
    status: 'available',
    summary: 'Record direct bookings, owner stays and maintenance blocks.',
    capabilities: ['Included in conflict detection, night counts and export feeds'],
    limitations: [],
  },
  {
    key: 'csv_import',
    name: 'Platform CSV exports',
    status: 'planned',
    summary: 'Upload earnings and payout exports from Airbnb, Vrbo and Booking.com.',
    capabilities: ['Historic stays for night counts', 'Revenue and payout reconciliation'],
    limitations: ['Not available yet. We are collecting sample files from design partners.'],
  },
  {
    key: 'hostaway',
    name: 'Hostaway',
    status: 'requires_approval',
    summary: 'Read reservations from a Hostaway account using a key you generate.',
    capabilities: ['Guest details and booking values for hosts already on Hostaway'],
    limitations: [
      'Not built yet. Offering it to other Hostaway customers requires Hostaway partner certification.',
    ],
  },
  {
    key: 'channex',
    name: 'Connected mode (Channex)',
    status: 'requires_approval',
    summary: 'Two-way availability and reservation sync through a certified channel manager.',
    capabilities: ['Near-real-time availability updates', 'Reservations with guest details'],
    limitations: [
      'Not built yet. Requires Channex certification and a commercial agreement.',
      'Replaces any channel manager you already use: Airbnb allows only one connected PMS per account.',
    ],
  },
  {
    key: 'airbnb_api',
    name: 'Airbnb API',
    status: 'not_available',
    summary: 'Direct Airbnb API access.',
    capabilities: [],
    limitations: ['Invitation-only for established software partners.'],
  },
  {
    key: 'booking_api',
    name: 'Booking.com Connectivity API',
    status: 'not_available',
    summary: 'Direct Booking.com connectivity.',
    capabilities: [],
    limitations: ['Booking.com has paused onboarding of new connectivity providers.'],
  },
  {
    key: 'vrbo_api',
    name: 'Vrbo / Expedia Group API',
    status: 'requires_approval',
    summary: 'Direct Vrbo connectivity.',
    capabilities: [],
    limitations: ['Limited to approved software providers; no public application route.'],
  },
];

/* -------------------------------------------------------------------------- */
/*  Calendar connections (imports)                                            */
/* -------------------------------------------------------------------------- */

export const CONNECTION_HEALTH = [
  'pending',
  'healthy',
  'stale',
  'failing',
  'suspicious',
  'paused',
] as const;
/**
 * - `pending`: never synced yet.
 * - `healthy`: last fetch succeeded recently.
 * - `stale`: no successful fetch for longer than {@link STALE_AFTER_MINUTES}.
 * - `failing`: the last fetch failed.
 * - `suspicious`: the feed suddenly lost most of its future events; cancellations were held back.
 * - `paused`: polling disabled by a member.
 */
export type ConnectionHealth = (typeof CONNECTION_HEALTH)[number];

export const STALE_AFTER_MINUTES = 180;

export const SYNC_ERROR_CODES = [
  'invalid_url',
  'blocked_destination',
  'dns_failed',
  'connection_failed',
  'timeout',
  'tls_error',
  'too_many_redirects',
  'http_unauthorized',
  'http_not_found',
  'http_rate_limited',
  'http_server_error',
  'http_error',
  'too_large',
  'invalid_calendar',
  'internal',
] as const;
export type SyncErrorCode = (typeof SYNC_ERROR_CODES)[number];

/** Human, actionable guidance per error, shown next to failing connections. */
export const SYNC_ERROR_HELP: Readonly<Record<SyncErrorCode, string>> = {
  invalid_url:
    'The link is not a valid https calendar address. Copy the export link again from the platform.',
  blocked_destination:
    'This address points to a private or reserved network and cannot be fetched.',
  dns_failed: 'The calendar host could not be found. Check the link for typos.',
  connection_failed:
    'The platform did not accept the connection. It may be temporarily unavailable; we will retry.',
  timeout: 'The platform took too long to respond. We will retry automatically.',
  tls_error: 'The platform’s secure connection could not be verified.',
  too_many_redirects:
    'The link redirected too many times. Copy a fresh export link from the platform.',
  http_unauthorized:
    'The platform refused access. The link was probably reset; copy the new export link.',
  http_not_found:
    'The calendar no longer exists at this link. The listing may have been unlisted or the link reset.',
  http_rate_limited: 'The platform asked us to slow down. We will retry later.',
  http_server_error: 'The platform returned a server error. We will retry automatically.',
  http_error: 'The platform returned an unexpected response.',
  too_large: 'The calendar is larger than we accept (5 MB).',
  invalid_calendar:
    'The link did not return an iCal calendar. Make sure you copied the export link, not the listing page.',
  internal: 'Something went wrong on our side. We have logged the error.',
};

export interface SyncError {
  code: SyncErrorCode;
  message: string;
  at: IsoDateTime;
  httpStatus?: number;
}

export interface ChannelConnection {
  id: Id;
  propertyId: Id;
  channel: ChannelKey;
  label: string | null;
  /** Non-secret hint of the imported URL, e.g. `www.airbnb.com/…/7f3a.ics`. The full URL is never returned. */
  urlHint: string;
  health: ConnectionHealth;
  paused: boolean;
  /** Generated demo feed; no network access involved. */
  isDemo: boolean;
  lastSyncAt: IsoDateTime | null;
  lastSuccessAt: IsoDateTime | null;
  nextSyncAt: IsoDateTime | null;
  lastError: SyncError | null;
  consecutiveFailures: number;
  /** Events in the last successful fetch. */
  eventCount: number;
  createdAt: IsoDateTime;
}

export interface CreateChannelConnectionRequest {
  propertyId: Id;
  channel: ChannelKey;
  url: string;
  label?: string;
}

export interface UpdateChannelConnectionRequest {
  label?: string | null;
  /** Replace the feed URL, e.g. after the platform reset it. */
  url?: string;
  paused?: boolean;
}

export interface ChannelConnectionListQuery {
  propertyId?: Id;
}

export interface TestFeedRequest {
  url: string;
  channel: ChannelKey;
}

export interface TestFeedResult {
  ok: boolean;
  eventCount: number;
  reservations: number;
  blocks: number;
  /** Earliest / latest dates found, for a quick sanity check. */
  range: { from: IsoDate; to: IsoDate } | null;
  error: SyncError | null;
}

export const SYNC_TRIGGERS = ['schedule', 'manual', 'initial'] as const;
export type SyncTrigger = (typeof SYNC_TRIGGERS)[number];

export const SYNC_RUN_STATUSES = ['success', 'not_modified', 'failed', 'held_back'] as const;
/** `held_back`: fetched fine but cancellations were not applied because the feed looked anomalous. */
export type SyncRunStatus = (typeof SYNC_RUN_STATUSES)[number];

export interface SyncRunStats {
  events: number;
  added: number;
  updated: number;
  cancelled: number;
  unchanged: number;
  ignored: number;
}

export interface SyncRun {
  id: Id;
  connectionId: Id;
  propertyId: Id;
  channel: ChannelKey;
  trigger: SyncTrigger;
  status: SyncRunStatus;
  startedAt: IsoDateTime;
  finishedAt: IsoDateTime;
  durationMs: number;
  httpStatus: number | null;
  stats: SyncRunStats;
  error: SyncError | null;
}

export interface SyncRunListQuery extends PageQuery {
  connectionId?: Id;
  propertyId?: Id;
  status?: SyncRunStatus;
}

/** Minimum time between manual "sync now" requests for one connection. */
export const MANUAL_SYNC_COOLDOWN_SECONDS = 60;

/* -------------------------------------------------------------------------- */
/*  Export feeds (our calendars, imported by platforms)                       */
/* -------------------------------------------------------------------------- */

export type ExportDestination = ChannelKey | 'any';

export interface ExportFeed {
  id: Id;
  propertyId: Id;
  /**
   * Platform that will import this feed. Events that originally came from this
   * platform are left out to avoid echoing them back.
   */
  destination: ExportDestination;
  /** Include manual and imported blocked dates, not only reservations. */
  includeBlocks: boolean;
  /**
   * Full secret URL to paste into the platform. Ends in `.ics`. Anyone holding
   * it can read the home's availability, so it is `null` for members who
   * cannot manage calendars (no `channels:write` permission).
   */
  url: string | null;
  lastAccessedAt: IsoDateTime | null;
  accessCount: number;
  createdAt: IsoDateTime;
}

export interface CreateExportFeedRequest {
  propertyId: Id;
  destination: ExportDestination;
  includeBlocks?: boolean;
}

export interface UpdateExportFeedRequest {
  includeBlocks?: boolean;
}

export interface ExportFeedListQuery {
  propertyId?: Id;
}
