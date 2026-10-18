import { worstHealth } from './sync-health.js';

describe('worstHealth', () => {
  it('is null without connections', () => {
    expect(worstHealth([])).toBeNull();
  });

  it('orders failing > suspicious > stale > pending > paused > healthy', () => {
    expect(worstHealth(['healthy', 'paused'])).toBe('paused');
    expect(worstHealth(['paused', 'pending', 'healthy'])).toBe('pending');
    expect(worstHealth(['pending', 'stale'])).toBe('stale');
    expect(worstHealth(['stale', 'suspicious', 'healthy'])).toBe('suspicious');
    expect(worstHealth(['healthy', 'failing', 'suspicious'])).toBe('failing');
  });

  it('returns the only state when all connections agree', () => {
    expect(worstHealth(['healthy', 'healthy'])).toBe('healthy');
  });
});
