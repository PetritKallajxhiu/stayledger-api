/** MongoDB collection names, in one place so raw queries never drift from schema names. */
export const COLLECTIONS = {
  users: 'users',
  sessions: 'sessions',
  authTokens: 'auth_tokens',
  signInAttempts: 'sign_in_attempts',
  organizations: 'organizations',
  memberships: 'memberships',
  invitations: 'invitations',
  properties: 'properties',
  connections: 'channel_connections',
  syncRuns: 'sync_runs',
  exportFeeds: 'export_feeds',
  reservations: 'reservations',
  conflicts: 'conflicts',
  compliance: 'property_compliance',
  alerts: 'alerts',
  activity: 'activity_events',
} as const;
