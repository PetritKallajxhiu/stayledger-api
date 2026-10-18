import type { ComplianceStatus } from '@stayledger/contracts';
import { complianceCounts, connectionCounts, propertyCounts } from './dashboard-summary.js';

function status(
  level: ComplianceStatus['level'],
  registration: Partial<ComplianceStatus['registration']> = {},
): ComplianceStatus {
  return {
    level,
    registration: { required: false, provided: false, valid: null, ...registration },
  } as ComplianceStatus;
}

describe('dashboard counters', () => {
  it('counts properties by status, defaulting to zero', () => {
    expect(propertyCounts([{ _id: 'active', count: 3 }])).toEqual({ active: 3, archived: 0 });
  });

  it('counts connections by health with a total', () => {
    expect(connectionCounts(['healthy', 'failing', 'healthy', 'paused', 'stale'])).toEqual({
      total: 5,
      healthy: 2,
      pending: 0,
      stale: 1,
      failing: 1,
      suspicious: 0,
      paused: 1,
    });
  });

  it('summarises compliance levels of tracked properties only', () => {
    expect(
      complianceCounts([
        status('not_tracked', { required: true }),
        status('ok', { required: true, provided: true }),
        status('approaching', { required: true }),
        status('at_limit'),
        status('over_limit'),
      ]),
    ).toEqual({ tracked: 4, approaching: 1, atOrOverLimit: 2, missingRegistration: 1 });
  });
});
