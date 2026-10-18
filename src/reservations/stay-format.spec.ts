import {
  channelLabel,
  entryLabel,
  formatDateRange,
  pluralizeNights,
  reclassificationSummary,
} from './stay-format.js';

describe('formatDateRange', () => {
  it('writes ranges within one month compactly', () => {
    expect(formatDateRange('2026-11-12', '2026-11-14')).toBe('12–14 Nov');
    expect(formatDateRange('2026-01-01', '2026-01-02')).toBe('1–2 Jan');
  });

  it('names both months when the range crosses a month', () => {
    expect(formatDateRange('2026-11-30', '2026-12-02')).toBe('30 Nov – 2 Dec');
  });

  it('adds years when the range crosses a year', () => {
    expect(formatDateRange('2026-12-30', '2027-01-02')).toBe('30 Dec 2026 – 2 Jan 2027');
  });

  it('distinguishes the same month in different years', () => {
    expect(formatDateRange('2026-11-12', '2027-11-10')).toBe('12 Nov 2026 – 10 Nov 2027');
  });
});

describe('labels', () => {
  it('names channels, falling back to "Manual"', () => {
    expect(channelLabel('booking_com')).toBe('Booking.com');
    expect(channelLabel('direct')).toBe('Direct');
    expect(channelLabel(null)).toBe('Manual');
  });

  it('describes reservations and blocks', () => {
    expect(entryLabel({ kind: 'reservation', channel: 'airbnb', blockReason: null })).toBe(
      'Airbnb reservation',
    );
    expect(entryLabel({ kind: 'block', channel: null, blockReason: 'owner_stay' })).toBe(
      'Block (Owner stay)',
    );
    expect(entryLabel({ kind: 'block', channel: null, blockReason: 'other' })).toBe('Block');
    expect(entryLabel({ kind: 'block', channel: 'vrbo', blockReason: null })).toBe('Vrbo block');
  });

  it('describes a member reclassifying an imported entry', () => {
    const stay = { channel: 'booking_com' as const, checkIn: '2026-11-12', checkOut: '2026-11-14' };
    expect(
      reclassificationSummary(
        { ...stay, kind: 'reservation', blockReason: null },
        'block',
        'Canal Loft',
      ),
    ).toBe('Booking.com reservation at Canal Loft (12–14 Nov) marked as a closure, not a stay');
    expect(
      reclassificationSummary(
        { ...stay, kind: 'block', blockReason: 'platform_block' },
        'reservation',
        'Canal Loft',
      ),
    ).toBe('Booking.com block at Canal Loft (12–14 Nov) marked as a booking');
  });

  it('pluralizes nights', () => {
    expect(pluralizeNights(1)).toBe('1 night');
    expect(pluralizeNights(3)).toBe('3 nights');
  });
});
