import type { BookingChannel, PropertyComplianceSettings } from '@stayledger/contracts';
import {
  complianceLevel,
  type ComplianceInput,
  computeComplianceStatus,
  type CountedStay,
  defaultComplianceSettings,
  limitReachedOn,
  normaliseRegistrationNumber,
} from './compliance-calculator.js';

const PROPERTY_ID = '64b7f0c2a1b2c3d4e5f60718';

function stay(
  checkIn: string,
  checkOut: string,
  overrides: Partial<CountedStay> = {},
): CountedStay {
  return {
    kind: 'reservation',
    status: 'confirmed',
    channel: 'airbnb',
    checkIn,
    checkOut,
    ...overrides,
  };
}

function settings(overrides: Partial<PropertyComplianceSettings> = {}): PropertyComplianceSettings {
  return { ...defaultComplianceSettings(PROPERTY_ID), jurisdiction: 'GB-LND', ...overrides };
}

function compute(overrides: Partial<ComplianceInput> = {}) {
  return computeComplianceStatus({
    propertyId: PROPERTY_ID,
    propertyName: 'Shoreditch Studio',
    settings: settings(),
    stays: [],
    year: 2026,
    today: '2026-06-15',
    limitEnforcementEntitled: true,
    ...overrides,
  });
}

/** `count` consecutive one-night stays starting on `from`. */
function nights(from: string, count: number, channel: BookingChannel = 'airbnb'): CountedStay[] {
  const start = new Date(`${from}T00:00:00Z`).getTime();
  return Array.from({ length: count }, (_, i) => {
    const day = (offset: number) =>
      new Date(start + (i + offset) * 86_400_000).toISOString().slice(0, 10);
    return stay(day(0), day(1), { channel });
  });
}

describe('computeComplianceStatus', () => {
  describe('tracking', () => {
    it('reports untracked properties with default settings but still counts their nights', () => {
      const status = compute({ settings: null, stays: [stay('2026-03-01', '2026-03-05')] });
      expect(status.level).toBe('not_tracked');
      expect(status.settings).toEqual(defaultComplianceSettings(PROPERTY_ID));
      expect(status.cap).toBeNull();
      expect(status.remainingNights).toBeNull();
      expect(status.usedRatio).toBeNull();
      expect(status.bookedNights).toBe(4);
      expect(status.registration).toEqual({ required: false, provided: false, valid: null });
      expect(status.enforcementActive).toBe(false);
    });

    it('treats a stored document without a jurisdiction as not tracked', () => {
      const status = compute({
        settings: settings({ jurisdiction: null, capOverride: 60, enforceInExportFeeds: true }),
        stays: nights('2026-01-10', 70),
      });
      expect(status.level).toBe('not_tracked');
      expect(status.cap).toBeNull();
      expect(status.enforcementActive).toBe(false);
    });
  });

  describe('what counts', () => {
    it('counts only confirmed guest reservations across every channel and source', () => {
      const status = compute({
        stays: [
          stay('2026-02-01', '2026-02-04', { channel: 'airbnb' }),
          stay('2026-02-10', '2026-02-12', { channel: 'booking_com' }),
          stay('2026-02-20', '2026-02-25', { channel: 'direct' }),
          stay('2026-03-01', '2026-03-08', { status: 'tentative', channel: 'vrbo' }),
          stay('2026-03-10', '2026-03-15', { status: 'cancelled' }),
          stay('2026-04-01', '2026-04-10', { kind: 'block', channel: null }),
          stay('2026-04-20', '2026-04-22', { kind: 'block', channel: 'airbnb' }),
        ],
      });
      expect(status.bookedNights).toBe(3 + 2 + 5);
      expect(status.byChannel).toEqual([
        { channel: 'direct', nights: 5 },
        { channel: 'airbnb', nights: 3 },
        { channel: 'booking_com', nights: 2 },
      ]);
    });

    it('splits stays that cross a year boundary', () => {
      const crossing = [stay('2025-12-29', '2026-01-03'), stay('2026-12-30', '2027-01-02')];
      expect(compute({ stays: crossing, year: 2025, today: '2025-06-01' }).bookedNights).toBe(3);
      expect(compute({ stays: crossing, year: 2026 }).bookedNights).toBe(2 + 2);
      expect(compute({ stays: crossing, year: 2027, today: '2027-01-01' }).bookedNights).toBe(1);
    });

    it('treats checkout as exclusive and ignores empty ranges', () => {
      const status = compute({
        stays: [stay('2026-05-01', '2026-05-02'), stay('2026-05-03', '2026-05-03')],
      });
      expect(status.bookedNights).toBe(1);
    });

    it('splits booked nights into stayed (before today) and upcoming', () => {
      const status = compute({
        today: '2026-06-15',
        stays: [
          stay('2026-06-01', '2026-06-05'),
          stay('2026-06-13', '2026-06-18'),
          stay('2026-06-15', '2026-06-16'),
          stay('2026-07-01', '2026-07-03'),
        ],
      });
      expect(status.bookedNights).toBe(4 + 5 + 1 + 2);
      expect(status.stayedNights).toBe(4 + 2);
    });

    it('limits stayed nights to the requested year', () => {
      const status = compute({
        year: 2025,
        today: '2026-01-02',
        stays: [stay('2025-12-30', '2026-01-04')],
      });
      expect(status.bookedNights).toBe(2);
      expect(status.stayedNights).toBe(2);
    });

    it('adds prior nights only for the year they were entered for', () => {
      const prior = settings({ priorNights: 20, priorNightsYear: 2026 });
      const stays = [stay('2026-08-01', '2026-08-06')];
      const current = compute({ settings: prior, stays });
      expect(current.priorNights).toBe(20);
      expect(current.totalNights).toBe(25);

      const nextYear = compute({ settings: prior, stays, year: 2027, today: '2027-01-05' });
      expect(nextYear.priorNights).toBe(0);
      expect(nextYear.settings.priorNights).toBe(20);
      expect(nextYear.totalNights).toBe(0);

      const staleYear = compute({ settings: settings({ priorNights: 20, priorNightsYear: 2025 }) });
      expect(staleYear.priorNights).toBe(0);
    });
  });

  describe('levels', () => {
    it.each([
      [0, 'ok', 90],
      [67, 'ok', 23],
      [68, 'approaching', 22],
      [87, 'approaching', 3],
      [88, 'at_limit', 2],
      [90, 'at_limit', 0],
      [91, 'over_limit', 0],
    ] as const)('London cap 90, buffer 2: %i nights → %s', (total, level, remaining) => {
      const status = compute({ settings: settings({ priorNights: total, priorNightsYear: 2026 }) });
      expect(status.cap).toBe(90);
      expect(status.totalNights).toBe(total);
      expect(status.level).toBe(level);
      expect(status.remainingNights).toBe(remaining);
      expect(status.usedRatio).toBeCloseTo(total / 90, 10);
    });

    it('distinguishes at_limit from over_limit independently of the buffer', () => {
      expect(complianceLevel({ tracked: true, cap: 30, totalNights: 30, bufferNights: 0 })).toBe(
        'at_limit',
      );
      expect(complianceLevel({ tracked: true, cap: 30, totalNights: 31, bufferNights: 0 })).toBe(
        'over_limit',
      );
      expect(complianceLevel({ tracked: true, cap: 30, totalNights: 29, bufferNights: 0 })).toBe(
        'approaching',
      );
      expect(complianceLevel({ tracked: true, cap: 30, totalNights: 20, bufferNights: 10 })).toBe(
        'at_limit',
      );
    });

    it('reports ok for jurisdictions without a cap, while registration still applies', () => {
      const status = compute({
        settings: settings({ jurisdiction: 'ES', priorNights: 300, priorNightsYear: 2026 }),
      });
      expect(status.level).toBe('ok');
      expect(status.cap).toBeNull();
      expect(status.remainingNights).toBeNull();
      expect(status.usedRatio).toBeNull();
      expect(status.limitReachedOn).toBeNull();
      expect(status.registration).toEqual({ required: true, provided: false, valid: null });
    });

    it('uses the cap override, which a custom rule requires', () => {
      const overridden = compute({
        settings: settings({ capOverride: 60, priorNights: 50, priorNightsYear: 2026 }),
      });
      expect(overridden.cap).toBe(60);
      expect(overridden.level).toBe('approaching');

      const custom = compute({
        settings: settings({ jurisdiction: 'custom', capOverride: 45 }),
        stays: nights('2026-02-01', 44),
      });
      expect(custom.cap).toBe(45);
      expect(custom.level).toBe('at_limit');

      const customWithoutCap = compute({ settings: settings({ jurisdiction: 'custom' }) });
      expect(customWithoutCap.cap).toBeNull();
      expect(customWithoutCap.level).toBe('ok');
    });
  });

  describe('limitReachedOn', () => {
    it('is the night on which prior plus booked nights, in date order, reach the cap', () => {
      const status = compute({
        settings: settings({ jurisdiction: 'NL-AMS', priorNights: 25, priorNightsYear: 2026 }),
        // Out of order on purpose: the count follows the calendar, not insertion order.
        stays: [stay('2026-09-01', '2026-09-05'), stay('2026-07-10', '2026-07-13')],
      });
      expect(status.totalNights).toBe(32);
      expect(status.level).toBe('over_limit');
      // 25 prior + 10, 11, 12 July + 1, 2 September = 30.
      expect(status.limitReachedOn).toBe('2026-09-02');
    });

    it('is null while bookings stay below the cap', () => {
      const status = compute({
        settings: settings({ jurisdiction: 'NL-AMS', priorNights: 20, priorNightsYear: 2026 }),
        stays: [stay('2026-07-10', '2026-07-19')],
      });
      expect(status.totalNights).toBe(29);
      expect(status.limitReachedOn).toBeNull();
    });

    it('is exactly the last night when the total equals the cap', () => {
      expect(limitReachedOn([stay('2026-03-01', '2026-03-31')], 2026, 0, 30)).toBe('2026-03-30');
    });

    it('ignores nights of other years and counts overlapping reservations separately', () => {
      const stays = [
        stay('2025-12-20', '2026-01-03'),
        stay('2026-01-02', '2026-01-04', { channel: 'vrbo' }),
      ];
      // 2026 nights in order: 1 Jan, 2 Jan (airbnb), 2 Jan (vrbo), 3 Jan.
      expect(limitReachedOn(stays, 2026, 0, 3)).toBe('2026-01-02');
      expect(limitReachedOn(stays, 2026, 0, 4)).toBe('2026-01-03');
      expect(limitReachedOn(stays, 2026, 0, 5)).toBeNull();
    });

    it('is null when prior nights alone already reach the cap', () => {
      const status = compute({
        settings: settings({ jurisdiction: 'NL-AMS', priorNights: 31, priorNightsYear: 2026 }),
        stays: [stay('2026-07-10', '2026-07-12')],
      });
      expect(status.level).toBe('over_limit');
      expect(status.limitReachedOn).toBeNull();
    });
  });

  describe('enforcement', () => {
    const atLimit = { priorNights: 88, priorNightsYear: 2026, enforceInExportFeeds: true };

    it('is active once the total reaches the cap minus the buffer', () => {
      expect(compute({ settings: settings(atLimit) }).enforcementActive).toBe(true);
      expect(
        compute({ settings: settings({ ...atLimit, priorNights: 87 }) }).enforcementActive,
      ).toBe(false);
      expect(
        compute({ settings: settings({ ...atLimit, priorNights: 87, bufferNights: 3 }) })
          .enforcementActive,
      ).toBe(true);
    });

    it('requires the setting, the plan entitlement, a cap and the current year', () => {
      expect(
        compute({ settings: settings({ ...atLimit, enforceInExportFeeds: false }) })
          .enforcementActive,
      ).toBe(false);
      expect(
        compute({ settings: settings(atLimit), limitEnforcementEntitled: false }).enforcementActive,
      ).toBe(false);
      expect(
        compute({ settings: settings({ ...atLimit, jurisdiction: 'ES' }) }).enforcementActive,
      ).toBe(false);
      expect(compute({ settings: settings(atLimit), today: '2027-01-01' }).enforcementActive).toBe(
        false,
      );
    });
  });

  describe('registration', () => {
    it.each([
      ['7505600012345', true],
      ['75056 00012 3ab', true],
      [' 750560001234X ', true],
      ['750560001234', false],
      ['ABC', false],
    ])('checks Paris number %j against the pattern → %s', (registrationNumber, valid) => {
      const status = compute({
        settings: settings({ jurisdiction: 'FR-PAR', registrationNumber }),
      });
      expect(status.registration).toEqual({ required: true, provided: true, valid });
    });

    it('cannot judge numbers for jurisdictions without a pattern', () => {
      const status = compute({
        settings: settings({ jurisdiction: 'NL-AMS', registrationNumber: '0363 1234 5678 9012' }),
      });
      expect(status.registration).toEqual({ required: true, provided: true, valid: null });
    });

    it('flags missing numbers where they are required', () => {
      for (const registrationNumber of [null, '', '   ']) {
        const status = compute({
          settings: settings({ jurisdiction: 'FR-PAR', registrationNumber }),
        });
        expect(status.registration).toEqual({ required: true, provided: false, valid: null });
      }
      expect(compute().registration).toEqual({ required: false, provided: false, valid: null });
    });

    it('normalises numbers to upper case without whitespace', () => {
      expect(normaliseRegistrationNumber(' 75 056\t0001 23ab ')).toBe('75056000123AB');
    });
  });

  it('sorts nights by channel in descending order', () => {
    const status = compute({
      stays: [
        ...nights('2026-01-05', 2, 'vrbo'),
        ...nights('2026-02-05', 5, 'booking_com'),
        ...nights('2026-03-05', 2, 'airbnb'),
        ...nights('2026-04-05', 7, 'direct'),
      ],
    });
    expect(status.byChannel).toEqual([
      { channel: 'direct', nights: 7 },
      { channel: 'booking_com', nights: 5 },
      { channel: 'airbnb', nights: 2 },
      { channel: 'vrbo', nights: 2 },
    ]);
  });
});
