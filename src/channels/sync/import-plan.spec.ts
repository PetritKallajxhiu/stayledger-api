import type { ClassifiedEvent } from '../ical/event-classifier.js';
import { type ImportContext, type ImportedEntry, planImport } from './import-plan.js';

const TODAY = '2026-10-18';

function incoming(uid: string, overrides: Partial<ClassifiedEvent> = {}): ClassifiedEvent {
  return {
    uid,
    checkIn: '2026-11-01',
    checkOut: '2026-11-04',
    kind: 'reservation',
    status: 'confirmed',
    blockReason: null,
    externalRef: null,
    feedSummary: 'Reserved',
    ...overrides,
  };
}

function stored(uid: string, overrides: Partial<ImportedEntry> = {}): ImportedEntry {
  return {
    id: `id-${uid}`,
    externalUid: uid,
    kind: 'reservation',
    status: 'confirmed',
    checkIn: '2026-11-01',
    checkOut: '2026-11-04',
    blockReason: null,
    missingCount: 0,
    cancellationReason: null,
    classifiedByMember: false,
    ...overrides,
  };
}

const context = (overrides: Partial<ImportContext> = {}): ImportContext => ({
  today: TODAY,
  previousHorizonEnd: '2027-10-01',
  applyRemovals: true,
  ...overrides,
});

describe('planImport', () => {
  it('adds new events, keeps unchanged ones and updates changed ones', () => {
    const plan = planImport(
      [stored('same'), stored('moved'), stored('kind')],
      [
        incoming('new'),
        incoming('same', { feedSummary: 'Reserved (renamed)' }),
        incoming('moved', { checkOut: '2026-11-05' }),
        incoming('kind', { kind: 'block', blockReason: 'platform_block' }),
      ],
      context(),
    );
    expect(plan.changes.map((change) => change.type)).toEqual(['add', 'seen', 'update', 'update']);
    expect(plan.stats).toEqual({ added: 1, updated: 2, cancelled: 0, unchanged: 1, ignored: 0 });
  });

  it('cancels an upcoming entry only after two consecutive absences', () => {
    const first = planImport([stored('gone')], [], context());
    expect(first.changes).toEqual([{ type: 'missing', id: 'id-gone' }]);
    expect(first.stats.cancelled).toBe(0);
    expect(first.awaitingConfirmation).toBe(1);

    const second = planImport([stored('gone', { missingCount: 1 })], [], context());
    expect(second.changes).toEqual([{ type: 'remove', id: 'id-gone' }]);
    expect(second.stats.cancelled).toBe(1);
    expect(second.awaitingConfirmation).toBe(0);
  });

  it('keeps past entries untouched when they drop out of the feed', () => {
    const plan = planImport(
      [
        stored('past', { checkIn: '2026-10-10', checkOut: '2026-10-15', missingCount: 5 }),
        stored('ends-today', { checkIn: '2026-10-15', checkOut: TODAY, missingCount: 1 }),
      ],
      [],
      context(),
    );
    expect(plan.changes).toEqual([]);
  });

  it('treats an in-progress stay as upcoming', () => {
    const plan = planImport(
      [stored('staying', { checkIn: '2026-10-15', checkOut: '2026-10-20', missingCount: 1 })],
      [],
      context(),
    );
    expect(plan.changes).toEqual([{ type: 'remove', id: 'id-staying' }]);
  });

  it('never cancels entries beyond the previous horizon, or without one', () => {
    const beyond = stored('far', {
      checkIn: '2027-12-01',
      checkOut: '2027-12-05',
      missingCount: 3,
    });
    expect(planImport([beyond], [], context()).changes).toEqual([
      { type: 'missing', id: 'id-far' },
    ]);
    expect(
      planImport([stored('x', { missingCount: 3 })], [], context({ previousHorizonEnd: null }))
        .changes,
    ).toEqual([{ type: 'missing', id: 'id-x' }]);
  });

  it('applies no removals when the fetch cannot prove absences', () => {
    const plan = planImport(
      [stored('a', { missingCount: 1 }), stored('b')],
      [incoming('c')],
      context({ applyRemovals: false }),
    );
    expect(plan.changes).toEqual([{ type: 'add', event: incoming('c') }]);
  });

  it('keeps the horizon over entries awaiting confirmation so the furthest booking can be cancelled', () => {
    const entries = [
      stored('near'),
      stored('far', { checkIn: '2027-03-01', checkOut: '2027-03-05' }),
    ];
    const first = planImport(
      entries,
      [incoming('near')],
      context({ previousHorizonEnd: '2027-03-05' }),
    );
    expect(first.horizonEnd).toBe('2027-03-05');
    expect(first.awaitingConfirmation).toBe(1);

    const second = planImport(
      [entries[0]!, { ...entries[1]!, missingCount: 1 }],
      [incoming('near')],
      context({ previousHorizonEnd: first.horizonEnd }),
    );
    expect(second.changes).toContainEqual({ type: 'remove', id: 'id-far' });
    expect(second.horizonEnd).toBe('2026-11-04');
  });

  it('keeps the previous horizon when the feed and pending entries are empty', () => {
    expect(planImport([], [], context({ previousHorizonEnd: '2027-01-01' })).horizonEnd).toBe(
      '2027-01-01',
    );
  });

  it('handles STATUS:CANCELLED in the feed', () => {
    const plan = planImport(
      [
        stored('active'),
        stored('done', { status: 'cancelled', cancellationReason: 'cancelled_in_feed' }),
      ],
      [
        incoming('active', { status: 'cancelled' }),
        incoming('done', { status: 'cancelled' }),
        incoming('fresh', { status: 'cancelled' }),
      ],
      context(),
    );
    expect(plan.changes.map((change) => change.type)).toEqual(['cancel', 'seen']);
    expect(plan.stats).toMatchObject({ cancelled: 1, unchanged: 1, ignored: 1, added: 0 });
  });

  it('reactivates entries that return after being cancelled by the feed', () => {
    const plan = planImport(
      [
        stored('back', {
          status: 'cancelled',
          cancellationReason: 'removed_from_feed',
          missingCount: 2,
        }),
        stored('manual', { status: 'cancelled', cancellationReason: 'manual' }),
      ],
      [incoming('back', { status: 'tentative' }), incoming('manual')],
      context(),
    );
    expect(plan.changes).toEqual([
      {
        type: 'update',
        id: 'id-back',
        event: incoming('back', { status: 'tentative' }),
        reactivated: true,
      },
      { type: 'seen', id: 'id-manual', event: incoming('manual') },
    ]);
    expect(plan.stats.updated).toBe(1);
  });

  describe('entries a member reclassified', () => {
    // A Booking.com "booking" the member marked as a closure.
    const closure = (overrides: Partial<ImportedEntry> = {}) =>
      stored('closure', {
        kind: 'block',
        blockReason: 'platform_block',
        classifiedByMember: true,
        ...overrides,
      });
    const asBlock = (event: ClassifiedEvent) => ({
      ...event,
      kind: 'block' as const,
      blockReason: 'platform_block' as const,
    });

    it('keeps the member’s kind while the feed shows the same dates', () => {
      const plan = planImport([closure()], [incoming('closure')], context());
      expect(plan.changes).toEqual([
        { type: 'seen', id: 'id-closure', event: asBlock(incoming('closure')) },
      ]);
      expect(plan.stats.updated).toBe(0);
    });

    it('follows new dates and status but keeps the member’s kind', () => {
      const moved = incoming('closure', { checkOut: '2026-11-06', status: 'tentative' });
      expect(planImport([closure()], [moved], context()).changes).toEqual([
        { type: 'update', id: 'id-closure', event: asBlock(moved), reactivated: false },
      ]);
    });

    it('keeps the member’s kind when a cancelled entry reappears', () => {
      const plan = planImport(
        [
          closure({
            status: 'cancelled',
            cancellationReason: 'removed_from_feed',
            missingCount: 2,
          }),
        ],
        [incoming('closure')],
        context(),
      );
      expect(plan.changes).toEqual([
        {
          type: 'update',
          id: 'id-closure',
          event: asBlock(incoming('closure')),
          reactivated: true,
        },
      ]);
    });

    it('keeps a reservation the member confirmed even if the feed calls it a block', () => {
      const booking = stored('booked', { classifiedByMember: true });
      const plan = planImport(
        [booking],
        [incoming('booked', { kind: 'block', blockReason: 'platform_block' })],
        context(),
      );
      expect(plan.changes).toEqual([{ type: 'seen', id: 'id-booked', event: incoming('booked') }]);
    });

    it('still follows the feed for entries nobody reclassified', () => {
      const plan = planImport(
        [stored('plain')],
        [incoming('plain', { kind: 'block', blockReason: 'platform_block' })],
        context(),
      );
      expect(plan.changes.map((change) => change.type)).toEqual(['update']);
    });
  });

  it('resets the absence counter when an entry reappears unchanged', () => {
    const plan = planImport([stored('flaky', { missingCount: 1 })], [incoming('flaky')], context());
    expect(plan.changes).toEqual([{ type: 'seen', id: 'id-flaky', event: incoming('flaky') }]);
  });
});
