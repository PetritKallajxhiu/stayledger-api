export const ROLES = ['owner', 'admin', 'manager', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'org:read',
  'org:update',
  'members:read',
  'members:manage',
  'properties:read',
  'properties:write',
  'channels:read',
  'channels:write',
  'channels:sync',
  'reservations:read',
  'reservations:write',
  'compliance:read',
  'compliance:write',
  'alerts:read',
  'alerts:manage',
  'activity:read',
  'billing:read',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const READ_ONLY: readonly Permission[] = [
  'org:read',
  'members:read',
  'properties:read',
  'channels:read',
  'reservations:read',
  'compliance:read',
  'alerts:read',
  'activity:read',
];

const OPERATIONS: readonly Permission[] = [
  ...READ_ONLY,
  'properties:write',
  'channels:write',
  'channels:sync',
  'reservations:write',
  'compliance:write',
  'alerts:manage',
];

/**
 * Role → permission map. The API enforces it; the web app only uses it to hide
 * actions the current member cannot perform.
 */
export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  owner: [...OPERATIONS, 'org:update', 'members:manage', 'billing:read'],
  admin: [...OPERATIONS, 'org:update', 'members:manage', 'billing:read'],
  manager: OPERATIONS,
  viewer: READ_ONLY,
};

/** Higher rank = more privileges. Members can only grant roles at or below their own rank. */
export const ROLE_RANK: Readonly<Record<Role, number>> = {
  owner: 40,
  admin: 30,
  manager: 20,
  viewer: 10,
};

export const ROLE_LABELS: Readonly<Record<Role, string>> = {
  owner: 'Owner',
  admin: 'Admin',
  manager: 'Manager',
  viewer: 'Viewer',
};

export const ROLE_DESCRIPTIONS: Readonly<Record<Role, string>> = {
  owner:
    'Full control, including workspace settings and team. Every workspace keeps at least one owner.',
  admin: 'Manages the team, workspace settings and all operations.',
  manager: 'Runs day-to-day operations: properties, calendars, reservations and compliance.',
  viewer: 'Read-only access, for co-hosts, owners or accountants.',
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function canAssignRole(actor: Role, target: Role): boolean {
  return ROLE_RANK[actor] >= ROLE_RANK[target];
}
