import { occupancy, type OccupancyEntry } from './occupancy.js';

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb';

function entry(
  propertyId: string,
  checkIn: string,
  checkOut: string,
  kind: OccupancyEntry['kind'] = 'reservation',
): OccupancyEntry {
  return { propertyId, kind, checkIn, checkOut };
}

describe('occupancy', () => {
  const today = '2026-06-15';

  it('is null without active properties', () => {
    expect(occupancy([], [], today)).toEqual({ bookedNights: 0, availableNights: 0, ratio: null });
  });

  it('counts booked nights against 30 nights per active property', () => {
    const result = occupancy(
      [entry(A, '2026-06-15', '2026-06-18'), entry(B, '2026-06-20', '2026-06-25')],
      [A, B],
      today,
    );
    expect(result).toEqual({ bookedNights: 8, availableNights: 60, ratio: 8 / 60 });
  });

  it('clips stays to the window, checkout exclusive', () => {
    const result = occupancy(
      [
        entry(A, '2026-06-10', '2026-06-17'),
        entry(A, '2026-07-12', '2026-07-20'),
        entry(A, '2026-07-15', '2026-07-18'),
        entry(A, '2026-06-01', '2026-06-15'),
      ],
      [A],
      today,
    );
    // 15 and 16 June, then 12, 13 and 14 July; the window ends before 15 July.
    expect(result.bookedNights).toBe(5);
  });

  it('counts a property-night once even when reservations overlap', () => {
    const result = occupancy(
      [entry(A, '2026-06-15', '2026-06-20'), entry(A, '2026-06-18', '2026-06-22')],
      [A],
      today,
    );
    expect(result.bookedNights).toBe(7);
  });

  it('removes blocked nights from the denominator unless they are also booked', () => {
    const result = occupancy(
      [
        entry(A, '2026-06-20', '2026-06-25', 'block'),
        entry(A, '2026-06-23', '2026-06-27'),
        entry(A, '2026-06-21', '2026-06-22', 'block'),
      ],
      [A],
      today,
    );
    // Blocked 20–24 June; 23 and 24 are booked, so 3 nights leave the denominator.
    expect(result).toEqual({ bookedNights: 4, availableNights: 27, ratio: 4 / 27 });
  });

  it('ignores entries of properties that are not active', () => {
    const result = occupancy(
      [entry(A, '2026-06-15', '2026-06-16'), entry(B, '2026-06-15', '2026-07-15', 'block')],
      [A],
      today,
    );
    expect(result).toEqual({ bookedNights: 1, availableNights: 30, ratio: 1 / 30 });
  });

  it('has no ratio when every night is blocked', () => {
    const result = occupancy([entry(A, '2026-06-01', '2026-08-01', 'block')], [A], today);
    expect(result).toEqual({ bookedNights: 0, availableNights: 0, ratio: null });
  });
});
