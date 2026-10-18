import type {
  ComplianceStatus,
  ConnectionHealth,
  DashboardSummary,
  PropertyStatus,
} from '@stayledger/contracts';

/** Pure reductions from aggregated rows to the dashboard's counters. */

export function propertyCounts(
  rows: readonly { _id: PropertyStatus; count: number }[],
): DashboardSummary['properties'] {
  const count = (status: PropertyStatus) => rows.find((row) => row._id === status)?.count ?? 0;
  return { active: count('active'), archived: count('archived') };
}

export function connectionCounts(
  healths: readonly ConnectionHealth[],
): DashboardSummary['connections'] {
  const count = (health: ConnectionHealth) => healths.filter((h) => h === health).length;
  return {
    total: healths.length,
    healthy: count('healthy'),
    pending: count('pending'),
    stale: count('stale'),
    failing: count('failing'),
    suspicious: count('suspicious'),
    paused: count('paused'),
  };
}

export function complianceCounts(
  statuses: readonly ComplianceStatus[],
): DashboardSummary['compliance'] {
  const tracked = statuses.filter((status) => status.level !== 'not_tracked');
  return {
    tracked: tracked.length,
    approaching: tracked.filter((status) => status.level === 'approaching').length,
    atOrOverLimit: tracked.filter(
      (status) => status.level === 'at_limit' || status.level === 'over_limit',
    ).length,
    missingRegistration: tracked.filter(
      (status) => status.registration.required && !status.registration.provided,
    ).length,
  };
}
