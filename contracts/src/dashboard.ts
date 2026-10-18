import type { ActivityEvent, Alert } from './alerts.js';
import type { IsoDate } from './common.js';
import type { Reservation } from './reservations.js';

export interface DashboardSummary {
  /** Organization-local date the summary was computed for. */
  today: IsoDate;
  properties: { active: number; archived: number };
  connections: {
    total: number;
    healthy: number;
    pending: number;
    stale: number;
    failing: number;
    suspicious: number;
    paused: number;
  };
  /** Guests arriving today or in the next 7 days (reservations only, not blocks). */
  upcomingArrivals: Reservation[];
  /** Guests checking out today or in the next 7 days. */
  upcomingDepartures: Reservation[];
  /** Reservations whose stay includes tonight. */
  inHouseTonight: number;
  /**
   * Booked share of nights over the next 30 days across active properties,
   * from calendar data only (blocks excluded from both numerator and denominator).
   */
  occupancyNext30: { bookedNights: number; availableNights: number; ratio: number | null };
  alerts: { critical: number; warning: number; latest: Alert[] };
  conflicts: { open: number };
  compliance: {
    tracked: number;
    approaching: number;
    atOrOverLimit: number;
    missingRegistration: number;
  };
  recentActivity: ActivityEvent[];
}

export interface DemoDataResult {
  properties: number;
  connections: number;
  reservations: number;
}
