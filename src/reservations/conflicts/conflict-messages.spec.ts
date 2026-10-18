import {
  conflictActivitySummary,
  conflictAlertKey,
  conflictMessage,
  conflictTitle,
} from './conflict-messages.js';

const DATES = { overlapStart: '2026-11-12', overlapEnd: '2026-11-14', nights: 2 };

describe('conflict wording', () => {
  it('keys alerts by conflict id', () => {
    expect(conflictAlertKey('abc')).toBe('conflict:abc');
  });

  it('titles conflicts with the property name', () => {
    expect(conflictTitle('double_booking', 'Canal 2B')).toBe('Double booking at Canal 2B');
    expect(conflictTitle('reservation_overlaps_block', 'Canal 2B')).toBe(
      'Booking overlaps a block at Canal 2B',
    );
  });

  it('names both platforms and the dates of a double booking', () => {
    const message = conflictMessage({ type: 'double_booking', ...DATES }, [
      { kind: 'reservation', channel: 'airbnb' },
      { kind: 'reservation', channel: 'booking_com' },
    ]);
    expect(message).toMatch(
      /^Airbnb and Booking\.com reservations overlap on 12–14 Nov \(2 nights\)\./,
    );
  });

  it('says "two" when both reservations come from the same platform', () => {
    const message = conflictMessage({ type: 'double_booking', ...DATES, nights: 1 }, [
      { kind: 'reservation', channel: 'direct' },
      { kind: 'reservation', channel: 'direct' },
    ]);
    expect(message).toMatch(/^Two Direct reservations overlap on 12–14 Nov \(1 night\)\./);
  });

  it('describes which side is the block, whatever the order', () => {
    const fromPlatform = conflictMessage({ type: 'reservation_overlaps_block', ...DATES }, [
      { kind: 'block', channel: 'airbnb' },
      { kind: 'reservation', channel: 'vrbo' },
    ]);
    expect(fromPlatform).toMatch(/^Vrbo reservation overlaps a block from Airbnb on 12–14 Nov/);

    const manualBlock = conflictMessage({ type: 'reservation_overlaps_block', ...DATES }, [
      { kind: 'reservation', channel: 'direct' },
      { kind: 'block', channel: null },
    ]);
    expect(manualBlock).toMatch(/^Direct reservation overlaps a manual block on 12–14 Nov/);
  });

  it('summarises state changes for the activity trail', () => {
    const conflict = { type: 'double_booking' as const, ...DATES };
    expect(conflictActivitySummary('detected', conflict, 'Canal 2B')).toBe(
      'Double booking detected at Canal 2B (12–14 Nov)',
    );
    expect(conflictActivitySummary('resolved', conflict, 'Canal 2B')).toBe(
      'Double booking at Canal 2B resolved (12–14 Nov)',
    );
    expect(
      conflictActivitySummary(
        'dismissed',
        { ...conflict, type: 'reservation_overlaps_block' },
        'Canal 2B',
      ),
    ).toBe('Booking overlapping a block at Canal 2B dismissed (12–14 Nov)');
  });
});
