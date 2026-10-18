import type { Id, IsoDate } from './common.js';
import type { BookingChannel } from './channels.js';

/**
 * Rules are informational aids, not legal advice. Every rule carries its
 * sources and the date it was last reviewed; members can override the cap.
 */
export const JURISDICTION_CODES = [
  'GB-LND',
  'FR-PAR',
  'FR',
  'NL-AMS',
  'NL-AMS-15',
  'ES',
  'custom',
] as const;
export type JurisdictionCode = (typeof JURISDICTION_CODES)[number];

export interface JurisdictionRule {
  code: JurisdictionCode;
  name: string;
  /** ISO 3166-1 alpha-2, or `null` for the custom rule. */
  country: string | null;
  /** Default annual cap on rented nights, `null` when the jurisdiction has no cap. */
  capNights: number | null;
  period: 'calendar_year';
  appliesTo: string;
  registration: {
    required: boolean;
    label: string;
    /** Regular expression source the normalised number (upper-case, no spaces) must match. */
    pattern: string | null;
    example: string | null;
  };
  notes: string[];
  sources: { title: string; url: string }[];
  lastReviewed: IsoDate;
}

export const JURISDICTIONS: Readonly<Record<JurisdictionCode, JurisdictionRule>> = {
  'GB-LND': {
    code: 'GB-LND',
    name: 'London (Greater London)',
    country: 'GB',
    capNights: 90,
    period: 'calendar_year',
    appliesTo: 'Entire homes let as short-term accommodation without planning permission.',
    registration: { required: false, label: 'Registration number', pattern: null, example: null },
    notes: [
      'The 90-night limit applies to the property across every platform and direct booking, not per platform.',
      'Airbnb blocks further bookings at 90 nights but only counts nights booked on Airbnb.',
      'England’s national short-term let registration scheme is expected from 2027.',
    ],
    sources: [
      {
        title: 'Deregulation Act 2015, s.44 (Greater London 90-night exemption)',
        url: 'https://www.legislation.gov.uk/ukpga/2015/20/notes/division/5/46',
      },
      {
        title: 'Airbnb: Responsible hosting in London',
        url: 'https://www.airbnb.com/help/article/1340',
      },
    ],
    lastReviewed: '2026-10-18',
  },
  'FR-PAR': {
    code: 'FR-PAR',
    name: 'Paris',
    country: 'FR',
    capNights: 90,
    period: 'calendar_year',
    appliesTo: 'Main residences let as furnished tourist accommodation.',
    registration: {
      required: true,
      label: 'Numéro d’enregistrement',
      pattern: '^\\d{11}[A-Z0-9]{2}$',
      example: '7505600012345',
    },
    notes: [
      'Paris lowered the cap for main residences from 120 to 90 days from 1 January 2025.',
      'The registration number must appear on every listing.',
      'Second homes need a change-of-use authorisation and are not covered by this rule.',
    ],
    sources: [
      {
        title: 'Ville de Paris: furnished tourist rentals, rules to follow',
        url: 'https://www.paris.fr/en/pages/furnished-vacation-rentals-rules-to-follow-34993',
      },
      {
        title: 'Service-public.fr: meublé de tourisme',
        url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F33175',
      },
    ],
    lastReviewed: '2026-10-18',
  },
  FR: {
    code: 'FR',
    name: 'France (other communes with registration)',
    country: 'FR',
    capNights: 120,
    period: 'calendar_year',
    appliesTo: 'Main residences in communes that require a declaration.',
    registration: {
      required: true,
      label: 'Numéro d’enregistrement',
      pattern: '^\\d{11}[A-Z0-9]{2}$',
      example: '0600000012345',
    },
    notes: [
      'Communes may lower the limit from 120 to 90 days. Check your commune and override the cap if needed.',
    ],
    sources: [
      {
        title: 'Service-public.fr: meublé de tourisme',
        url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F33175',
      },
    ],
    lastReviewed: '2026-10-18',
  },
  'NL-AMS': {
    code: 'NL-AMS',
    name: 'Amsterdam',
    country: 'NL',
    capNights: 30,
    period: 'calendar_year',
    appliesTo: 'Entire homes let as holiday rentals.',
    registration: { required: true, label: 'Registration number', pattern: null, example: null },
    notes: [
      'A holiday rental permit and registration number are required, and the city must be notified before every stay.',
      'Airbnb does not block bookings automatically at the limit in Amsterdam.',
    ],
    sources: [
      {
        title: 'Airbnb: Responsible hosting in Amsterdam',
        url: 'https://www.airbnb.com/help/article/860',
      },
    ],
    lastReviewed: '2026-10-18',
  },
  'NL-AMS-15': {
    code: 'NL-AMS-15',
    name: 'Amsterdam (15-night neighbourhoods)',
    country: 'NL',
    capNights: 15,
    period: 'calendar_year',
    appliesTo: 'Entire homes in designated Centrum and De Pijp neighbourhoods from 1 April 2026.',
    registration: { required: true, label: 'Registration number', pattern: null, example: null },
    notes: ['Sources disagree on the final list of neighbourhoods. Confirm with the municipality.'],
    sources: [
      {
        title: 'NH Nieuws: stricter holiday rental rules in Amsterdam (1 April 2026)',
        url: 'https://www.nhnieuws.nl/nieuws/358522/regels-vakantieverhuur-in-amsterdam-vanaf-nu-strenger-dit-verandert-er',
      },
    ],
    lastReviewed: '2026-10-18',
  },
  ES: {
    code: 'ES',
    name: 'Spain (registration only)',
    country: 'ES',
    capNights: null,
    period: 'calendar_year',
    appliesTo: 'Short-term rentals that must carry a regional registration number.',
    registration: { required: true, label: 'Registration number', pattern: null, example: null },
    notes: [
      'In May 2026 the Supreme Court partially annulled the national registry procedure; regional registration remains mandatory.',
    ],
    sources: [
      {
        title: 'Osborne Clarke: Supreme Court annuls the national short-term rental register',
        url: 'https://www.osborneclarke.com/es/insights/el-tribunal-supremo-anula-el-registro-nacional-de-alquileres-de-corta-duracion',
      },
    ],
    lastReviewed: '2026-10-18',
  },
  custom: {
    code: 'custom',
    name: 'Custom rule',
    country: null,
    capNights: null,
    period: 'calendar_year',
    appliesTo: 'Any local limit you need to track.',
    registration: { required: false, label: 'Registration number', pattern: null, example: null },
    notes: ['Set the annual night cap that applies to this property.'],
    sources: [],
    lastReviewed: '2026-10-18',
  },
};

/** Share of the cap at which a property is flagged as approaching its limit. */
export const COMPLIANCE_APPROACHING_RATIO = 0.75;

export const COMPLIANCE_LEVELS = [
  'not_tracked',
  'ok',
  'approaching',
  'at_limit',
  'over_limit',
] as const;
export type ComplianceLevel = (typeof COMPLIANCE_LEVELS)[number];

export interface PropertyComplianceSettings {
  propertyId: Id;
  jurisdiction: JurisdictionCode | null;
  /** Overrides the jurisdiction’s default cap. Required for `custom`. */
  capOverride: number | null;
  registrationNumber: string | null;
  /** Nights rented this calendar year before the property was tracked here. */
  priorNights: number;
  priorNightsYear: number | null;
  /** When the cap (minus the buffer) is reached, export feeds block the rest of the year. */
  enforceInExportFeeds: boolean;
  /** Safety margin in nights, covering platform sync lag. */
  bufferNights: number;
}

export interface UpdatePropertyComplianceRequest {
  jurisdiction: JurisdictionCode | null;
  capOverride?: number | null;
  registrationNumber?: string | null;
  priorNights?: number;
  enforceInExportFeeds?: boolean;
  bufferNights?: number;
}

export interface ComplianceStatus {
  propertyId: Id;
  propertyName: string;
  year: number;
  settings: PropertyComplianceSettings;
  /** Effective cap, `null` when not capped. */
  cap: number | null;
  /** Nights of confirmed reservations in the year, across all channels, including future stays. */
  bookedNights: number;
  /** Booked nights before today (already stayed). */
  stayedNights: number;
  priorNights: number;
  totalNights: number;
  remainingNights: number | null;
  /** 0–1+, `null` when not capped. */
  usedRatio: number | null;
  level: ComplianceLevel;
  /** Date on which the cap is reached by current bookings, if it is. */
  limitReachedOn: IsoDate | null;
  enforcementActive: boolean;
  registration: {
    required: boolean;
    provided: boolean;
    valid: boolean | null;
  };
  byChannel: { channel: BookingChannel; nights: number }[];
}

export interface ComplianceOverview {
  year: number;
  statuses: ComplianceStatus[];
}
