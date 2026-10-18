import { JURISDICTIONS } from '@stayledger/contracts';
import { DEMO_PROPERTIES, demoFeedUrl, demoPriorNights, demoStayDates } from './demo-scenario.js';

describe('demo scenario', () => {
  it('describes four properties with ten calendar connections', () => {
    expect(DEMO_PROPERTIES.map((p) => p.scenario)).toEqual([
      'canal',
      'shoreditch',
      'marais',
      'lisbon',
    ]);
    expect(DEMO_PROPERTIES.flatMap((p) => p.channels)).toHaveLength(10);
    expect(new Set(DEMO_PROPERTIES.map((p) => p.color)).size).toBe(4);
  });

  it('targets the intended compliance level for each tracked property', () => {
    const levels = DEMO_PROPERTIES.flatMap(({ scenario, compliance }) => {
      if (!compliance) return [];
      const cap = JURISDICTIONS[compliance.jurisdiction].capNights ?? Infinity;
      return [
        {
          scenario,
          ratio: compliance.targetNights / cap,
          remaining: cap - compliance.targetNights,
        },
      ];
    });
    expect(levels).toEqual([
      { scenario: 'canal', ratio: 0.8, remaining: 6 },
      { scenario: 'shoreditch', ratio: 89 / 90, remaining: 1 },
      { scenario: 'marais', ratio: 40 / 90, remaining: 50 },
    ]);
  });

  it('keeps Lisbon untracked and without export feeds', () => {
    const lisbon = DEMO_PROPERTIES.find((p) => p.scenario === 'lisbon');
    expect(lisbon).toMatchObject({ compliance: null, exportDestinations: [] });
    expect(lisbon?.channels).toContain('holidu');
  });

  it('builds feed URLs and dates relative to today', () => {
    expect(demoFeedUrl('canal', 'booking_com')).toBe('demo://canal/booking_com');
    expect(demoStayDates('2026-12-30', { from: 1, to: 4 })).toEqual({
      checkIn: '2026-12-31',
      checkOut: '2027-01-03',
    });
  });

  it('never makes prior nights negative', () => {
    expect(demoPriorNights(24, 21)).toBe(3);
    expect(demoPriorNights(24, 30)).toBe(0);
  });
});
