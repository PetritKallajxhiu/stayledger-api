import type { BookingChannel, ExportDestination, ReservationSource } from '@stayledger/contracts';
import { Types } from 'mongoose';
import { type DetectionRecord, type ExportedFeedRecord, findEchoes } from './echoes.js';

const canal = new Types.ObjectId();
const dock = new Types.ObjectId();

function record(
  propertyId: Types.ObjectId,
  channel: BookingChannel,
  checkIn: string,
  checkOut: string,
  options: { source?: ReservationSource; connected?: boolean; limitEcho?: boolean } = {},
): DetectionRecord {
  const source = options.source ?? (channel === 'direct' ? 'manual' : 'ical');
  return {
    _id: new Types.ObjectId(),
    propertyId,
    kind: 'reservation',
    status: 'confirmed',
    source,
    channel,
    connectionId: source !== 'manual' && options.connected !== false ? new Types.ObjectId() : null,
    limitEcho: options.limitEcho ?? false,
    checkIn,
    checkOut,
  };
}

function feed(propertyId: Types.ObjectId, destination: ExportDestination): ExportedFeedRecord {
  return { propertyId, destination, includeBlocks: true };
}

const echoFlags = (echoes: Set<string>, ...records: DetectionRecord[]) =>
  records.map((r) => echoes.has(r._id.toHexString()));

describe('findEchoes', () => {
  it('judges every property against its own export feeds', () => {
    const canalDirect = record(canal, 'direct', '2026-11-02', '2026-11-06');
    const canalEcho = record(canal, 'booking_com', '2026-11-02', '2026-11-06');
    const dockDirect = record(dock, 'direct', '2026-11-02', '2026-11-06');
    const dockBooking = record(dock, 'booking_com', '2026-11-02', '2026-11-06');

    const echoes = findEchoes(
      [canalDirect, canalEcho, dockDirect, dockBooking],
      [feed(canal, 'booking_com')],
    );
    expect(echoFlags(echoes, canalDirect, canalEcho, dockDirect, dockBooking)).toEqual([
      false,
      true,
      false,
      false,
    ]);
  });

  it('keeps entries of a removed connection, and demo imports, recognisable as echoes', () => {
    const direct = record(canal, 'direct', '2026-09-10', '2026-09-14');
    const detached = record(canal, 'booking_com', '2026-09-10', '2026-09-14', { connected: false });
    const demo = record(canal, 'vrbo', '2026-09-10', '2026-09-14', { source: 'demo' });
    const echoes = findEchoes(
      [direct, detached, demo],
      [feed(canal, 'booking_com'), feed(canal, 'vrbo')],
    );
    expect(echoFlags(echoes, direct, detached, demo)).toEqual([false, true, true]);
  });

  it('never treats entries typed in by a member as echoes', () => {
    const imported = record(canal, 'booking_com', '2026-11-02', '2026-11-06');
    const typedIn = record(canal, 'airbnb', '2026-11-02', '2026-11-06', { source: 'manual' });
    const echoes = findEchoes([imported, typedIn], [feed(canal, 'any')]);
    expect(echoFlags(echoes, imported, typedIn)).toEqual([true, false]);
  });

  it('recognises copies of our limit block for every property, with or without feeds', () => {
    // Enforcement ended and the feeds were removed; the flag still holds.
    const canalLimit = record(canal, 'booking_com', '2026-10-18', '2027-01-01', {
      limitEcho: true,
    });
    const dockLimit = record(dock, 'agoda', '2026-10-20', '2027-01-01', { limitEcho: true });
    const dockStay = record(dock, 'direct', '2026-11-02', '2026-11-06');
    const echoes = findEchoes([canalLimit, dockLimit, dockStay], [feed(canal, 'booking_com')]);
    expect(echoFlags(echoes, canalLimit, dockLimit, dockStay)).toEqual([true, true, false]);
  });

  it('cannot recognise an echo when the stays it mirrors were not loaded', () => {
    // Booking.com merged two stays into one range; only the first was loaded.
    const first = record(canal, 'direct', '2026-12-28', '2027-01-01');
    const merged = record(canal, 'booking_com', '2026-12-28', '2027-01-04');
    expect(findEchoes([first, merged], [feed(canal, 'booking_com')]).size).toBe(0);
  });
});
