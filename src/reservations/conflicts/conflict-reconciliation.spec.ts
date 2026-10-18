import type { ConflictStatus } from '@stayledger/contracts';
import type { DetectedConflict } from './conflict-detector.js';
import { reconcileConflicts, type StoredConflict } from './conflict-reconciliation.js';

function detected(key: string, overrides: Partial<DetectedConflict> = {}): DetectedConflict {
  const [a = '', b = ''] = key.split(':');
  return {
    key,
    type: 'double_booking',
    severity: 'critical',
    reservationIds: [a, b],
    channels: ['direct', 'airbnb'],
    overlapStart: '2026-11-12',
    overlapEnd: '2026-11-14',
    nights: 2,
    ...overrides,
  };
}

function stored(key: string, status: ConflictStatus, overrides: Partial<DetectedConflict> = {}) {
  const { type, channels, overlapStart, overlapEnd, nights } = detected(key, overrides);
  return {
    id: `id-${key}`,
    key,
    status,
    type,
    channels,
    overlapStart,
    overlapEnd,
    nights,
  } satisfies StoredConflict;
}

/** Every stored overlap below ends after this day unless a test says otherwise. */
const TODAY = '2026-10-18';

describe('reconcileConflicts', () => {
  it('opens newly detected conflicts', () => {
    const changes = reconcileConflicts([], [detected('a:b')], TODAY);
    expect(changes.opened.map((c) => c.key)).toEqual(['a:b']);
    expect(changes.resolved).toEqual([]);
  });

  it('leaves unchanged open and dismissed conflicts alone', () => {
    const changes = reconcileConflicts(
      [stored('a:b', 'open'), stored('c:d', 'dismissed')],
      [detected('a:b'), detected('c:d')],
      TODAY,
    );
    expect(changes).toEqual({
      opened: [],
      reopened: [],
      refreshed: [],
      resolved: [],
      lapsed: [],
      expired: [],
    });
  });

  it('refreshes open and dismissed conflicts whose details changed', () => {
    const changes = reconcileConflicts(
      [stored('a:b', 'open'), stored('c:d', 'dismissed')],
      [
        detected('a:b', { overlapEnd: '2026-11-15', nights: 3 }),
        detected('c:d', { channels: ['direct', 'vrbo'] }),
      ],
      TODAY,
    );
    expect(changes.refreshed.map(({ id, status }) => [id, status])).toEqual([
      ['id-a:b', 'open'],
      ['id-c:d', 'dismissed'],
    ]);
    expect(changes.refreshed[0]?.detected.nights).toBe(3);
  });

  it('refreshes when the conflict type changes, remembering the previous type', () => {
    const changes = reconcileConflicts(
      [stored('a:b', 'open', { type: 'reservation_overlaps_block', severity: 'warning' })],
      [detected('a:b')],
      TODAY,
    );
    expect(changes.refreshed).toMatchObject([
      {
        id: 'id-a:b',
        previousType: 'reservation_overlaps_block',
        detected: { type: 'double_booking' },
      },
    ]);
  });

  it('resolves open conflicts that are no longer detected', () => {
    const changes = reconcileConflicts([stored('a:b', 'open')], [], TODAY);
    expect(changes.resolved.map((c) => c.id)).toEqual(['id-a:b']);
  });

  it('keeps dismissed conflicts dismissed while they persist and expires them afterwards', () => {
    expect(
      reconcileConflicts([stored('a:b', 'dismissed')], [detected('a:b')], TODAY).expired,
    ).toEqual([]);
    expect(
      reconcileConflicts([stored('a:b', 'dismissed')], [], TODAY).expired.map((c) => c.id),
    ).toEqual(['id-a:b']);
  });

  it('reopens resolved conflicts that are detected again', () => {
    const changes = reconcileConflicts([stored('a:b', 'resolved')], [detected('a:b')], TODAY);
    expect(changes.reopened.map(({ id, status }) => [id, status])).toEqual([
      ['id-a:b', 'resolved'],
    ]);
    expect(changes.opened).toEqual([]);
  });

  it('reopens a dismissed warning that turns into a double booking', () => {
    // The member accepted a booking overlapping a block; two guests on the same nights is new.
    const changes = reconcileConflicts(
      [stored('a:b', 'dismissed', { type: 'reservation_overlaps_block', severity: 'warning' })],
      [detected('a:b')],
      TODAY,
    );
    expect(changes.reopened).toMatchObject([
      { id: 'id-a:b', status: 'dismissed', detected: { type: 'double_booking' } },
    ]);
    expect(changes.refreshed).toEqual([]);
  });

  it('keeps a dismissed double booking dismissed when it becomes a warning', () => {
    const changes = reconcileConflicts(
      [stored('a:b', 'dismissed')],
      [detected('a:b', { type: 'reservation_overlaps_block', severity: 'warning' })],
      TODAY,
    );
    expect(changes.reopened).toEqual([]);
    expect(changes.refreshed.map(({ status }) => status)).toEqual(['dismissed']);
  });

  it('leaves resolved conflicts that stay undetected alone', () => {
    expect(reconcileConflicts([stored('a:b', 'resolved')], [], TODAY)).toEqual({
      opened: [],
      reopened: [],
      refreshed: [],
      resolved: [],
      lapsed: [],
      expired: [],
    });
  });

  it('lets open conflicts whose overlap is over lapse instead of resolving them', () => {
    const changes = reconcileConflicts(
      [
        stored('a:b', 'open', { overlapStart: '2026-10-12', overlapEnd: '2026-10-15', nights: 3 }),
        stored('c:d', 'open', { overlapStart: '2026-10-16', overlapEnd: TODAY, nights: 2 }),
        stored('e:f', 'open', { overlapStart: '2026-10-16', overlapEnd: '2026-10-19', nights: 3 }),
        stored('g:h', 'dismissed', { overlapStart: '2026-10-01', overlapEnd: '2026-10-03' }),
      ],
      [],
      TODAY,
    );
    expect(changes.lapsed.map((c) => c.id)).toEqual(['id-a:b', 'id-c:d']);
    // Still under way, so its end is news.
    expect(changes.resolved.map((c) => c.id)).toEqual(['id-e:f']);
    expect(changes.expired.map((c) => c.id)).toEqual(['id-g:h']);
  });
});
