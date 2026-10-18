import {
  importedFrom,
  isImported,
  isReclassifiable,
  planReservationUpdate,
} from './reservation-rules.js';

type Entry = Parameters<typeof planReservationUpdate>[0];

const MANUAL: Entry = {
  kind: 'reservation',
  status: 'confirmed',
  source: 'manual',
  channel: 'direct',
  checkIn: '2026-11-10',
  checkOut: '2026-11-14',
  nights: 4,
  guestName: 'Ana',
  guestCount: 2,
  externalRef: null,
  notes: null,
  blockReason: null,
};

const IMPORTED: Entry = { ...MANUAL, source: 'ical', channel: 'airbnb', guestName: null };

describe('planReservationUpdate', () => {
  describe('manual entries', () => {
    it('accepts every field and recomputes nights', () => {
      const plan = planReservationUpdate(MANUAL, {
        checkOut: '2026-11-16',
        channel: 'vrbo',
        status: 'tentative',
        guestName: 'Ben',
        guestCount: 3,
        externalRef: 'HM123',
        notes: 'Late arrival',
      });
      expect(plan).toEqual({
        ok: true,
        affectsAvailability: true,
        changes: {
          checkOut: '2026-11-16',
          nights: 6,
          channel: 'vrbo',
          status: 'tentative',
          guestName: 'Ben',
          guestCount: 3,
          externalRef: 'HM123',
          notes: 'Late arrival',
        },
      });
    });

    it('validates the resulting dates together', () => {
      const plan = planReservationUpdate(MANUAL, { checkIn: '2026-11-14' });
      expect(plan).toMatchObject({ ok: false, errors: [{ field: 'checkOut' }] });
    });

    it('clears nullable fields with null', () => {
      const plan = planReservationUpdate(MANUAL, { guestName: null, guestCount: null });
      expect(plan).toEqual({
        ok: true,
        affectsAvailability: false,
        changes: { guestName: null, guestCount: null },
      });
    });

    it('drops values that do not change anything', () => {
      const plan = planReservationUpdate(MANUAL, {
        checkIn: '2026-11-10',
        channel: 'direct',
        guestName: 'Ana',
      });
      expect(plan).toEqual({ ok: true, affectsAvailability: false, changes: {} });
    });

    it('applies channel to reservations and block reasons to blocks only', () => {
      const block: Entry = { ...MANUAL, kind: 'block', channel: null, blockReason: 'other' };
      expect(planReservationUpdate(block, { channel: 'airbnb', blockReason: null })).toEqual({
        ok: true,
        affectsAvailability: false,
        changes: {},
      });
      expect(planReservationUpdate(block, { blockReason: 'maintenance' })).toMatchObject({
        changes: { blockReason: 'maintenance' },
      });
      expect(planReservationUpdate(MANUAL, { blockReason: 'maintenance' })).toMatchObject({
        changes: {},
      });
    });

    it('turns a reservation into a block without a channel', () => {
      expect(planReservationUpdate(MANUAL, { kind: 'block' })).toEqual({
        ok: true,
        affectsAvailability: true,
        changes: { kind: 'block', channel: null, blockReason: 'other' },
      });
      expect(
        planReservationUpdate(MANUAL, {
          kind: 'block',
          blockReason: 'owner_stay',
          channel: 'vrbo',
        }),
      ).toMatchObject({
        ok: true,
        changes: { kind: 'block', channel: null, blockReason: 'owner_stay' },
      });
    });

    it('turns a block into a reservation only with a channel', () => {
      const block: Entry = { ...MANUAL, kind: 'block', channel: null, blockReason: 'maintenance' };
      expect(planReservationUpdate(block, { kind: 'reservation', channel: 'direct' })).toEqual({
        ok: true,
        affectsAvailability: true,
        changes: { kind: 'reservation', channel: 'direct', blockReason: null },
      });
      expect(planReservationUpdate(block, { kind: 'reservation' })).toEqual({
        ok: false,
        detail: 'A reservation needs a channel.',
        errors: [
          {
            field: 'channel',
            message: 'Choose where the booking came from (direct or a platform).',
          },
        ],
      });
    });

    it('treats an unchanged kind as no change', () => {
      expect(planReservationUpdate(MANUAL, { kind: 'reservation' })).toEqual({
        ok: true,
        affectsAvailability: false,
        changes: {},
      });
    });

    it('lets cancelled entries be edited but not reopened', () => {
      const cancelled: Entry = { ...MANUAL, status: 'cancelled' };
      expect(planReservationUpdate(cancelled, { notes: 'Refunded' })).toMatchObject({
        ok: true,
        changes: { notes: 'Refunded' },
      });
      expect(planReservationUpdate(cancelled, { status: 'confirmed' })).toMatchObject({
        ok: false,
        errors: [{ field: 'status' }],
      });
    });
  });

  describe('imported entries', () => {
    it('accept guest details and notes', () => {
      const plan = planReservationUpdate(IMPORTED, {
        guestName: 'Chloé',
        guestCount: 4,
        notes: 'Airbnb guest',
      });
      expect(plan).toEqual({
        ok: true,
        affectsAvailability: false,
        changes: { guestName: 'Chloé', guestCount: 4, notes: 'Airbnb guest' },
      });
    });

    it('reject every other field, naming the platform', () => {
      const plan = planReservationUpdate(IMPORTED, {
        checkIn: '2026-11-11',
        status: 'tentative',
        externalRef: 'X',
        notes: 'fine',
      });
      expect(plan).toEqual({
        ok: false,
        detail: 'Imported entries only accept guest details and notes.',
        errors: ['checkIn', 'status', 'externalRef'].map((field) => ({
          field,
          message: 'Imported from Airbnb; change it on the platform.',
        })),
      });
    });

    it('reject a kind change on platforms that tell bookings from blocks', () => {
      expect(planReservationUpdate(IMPORTED, { kind: 'block' })).toEqual({
        ok: false,
        detail: 'The type of this imported entry cannot be changed.',
        errors: [
          {
            field: 'kind',
            message: 'Airbnb marks bookings and blocks itself, so this cannot be changed.',
          },
        ],
      });
      const vrbo: Entry = { ...IMPORTED, channel: 'vrbo' };
      expect(planReservationUpdate(vrbo, { kind: 'block', notes: 'hold' })).toMatchObject({
        ok: false,
        errors: [
          {
            field: 'kind',
            message: 'Vrbo marks bookings and blocks itself, so this cannot be changed.',
          },
        ],
      });
    });

    it('accept a kind change on date-only platforms, marked as the member’s choice', () => {
      const booking: Entry = { ...IMPORTED, channel: 'booking_com' };
      expect(planReservationUpdate(booking, { kind: 'block', notes: 'Owner closed it' })).toEqual({
        ok: true,
        affectsAvailability: true,
        changes: {
          kind: 'block',
          blockReason: 'platform_block',
          classifiedByMember: true,
          notes: 'Owner closed it',
        },
      });
      const closure: Entry = {
        ...booking,
        kind: 'block',
        blockReason: 'platform_block',
        classifiedByMember: true,
      };
      expect(planReservationUpdate(closure, { kind: 'reservation' })).toEqual({
        ok: true,
        affectsAvailability: true,
        changes: { kind: 'reservation', blockReason: null },
      });
      expect(planReservationUpdate(closure, { kind: 'block' })).toEqual({
        ok: true,
        affectsAvailability: false,
        changes: {},
      });
    });

    it('still reject other fields on date-only platforms', () => {
      const demo: Entry = { ...IMPORTED, source: 'demo', channel: 'agoda' };
      expect(planReservationUpdate(demo, { kind: 'block', checkIn: '2026-11-11' })).toEqual({
        ok: false,
        detail: 'Imported entries only accept guest details and notes.',
        errors: [{ field: 'checkIn', message: 'Imported from Agoda; change it on the platform.' }],
      });
    });

    it('treat demo entries like imported ones', () => {
      expect(
        planReservationUpdate({ ...IMPORTED, source: 'demo' }, { checkOut: '2026-11-20' }).ok,
      ).toBe(false);
    });
  });
});

describe('isImported / importedFrom', () => {
  it('classifies sources', () => {
    expect(isImported({ source: 'manual' })).toBe(false);
    expect(isImported({ source: 'ical' })).toBe(true);
    expect(isImported({ source: 'demo' })).toBe(true);
  });

  it('allows reclassifying date-only platforms only', () => {
    expect(isReclassifiable({ channel: 'booking_com' })).toBe(true);
    expect(isReclassifiable({ channel: 'other' })).toBe(true);
    expect(isReclassifiable({ channel: 'airbnb' })).toBe(false);
    expect(isReclassifiable({ channel: 'vrbo' })).toBe(false);
    expect(isReclassifiable({ channel: 'direct' })).toBe(false);
    expect(isReclassifiable({ channel: null })).toBe(false);
  });

  it('names the platform', () => {
    expect(importedFrom({ channel: 'booking_com' })).toBe('Booking.com');
    expect(importedFrom({ channel: null })).toBe('a calendar feed');
  });
});
