import type { Role } from '@civicpulse/contracts';
import { ForbiddenError } from '../common/errors/AppError';

export const ALL_ROLES: Role[] = [
  'citizen',
  'community_contributor',
  'field_worker',
  'department_operator',
  'supervisor',
  'city_admin',
  'platform_admin',
];

export const CITIZEN_PERMISSIONS = [
  'issue:create',
  'issue:read:public',
  'issue:follow',
  'issue:observe',
  'issue:verify',
  'issue:report_content',
  'issue:appeal',
  'profile:manage',
  'notification:manage',
];

export const PERMISSIONS: Record<Role, string[]> = {
  citizen: CITIZEN_PERMISSIONS,
  community_contributor: [...CITIZEN_PERMISSIONS, 'issue:observe:extended', 'issue:flag_duplicate'],
  field_worker: [
    'issue:read:public',
    'issue:read:assigned',
    'issue:update_status',
    'issue:update_status:assigned',
    'issue:resolve',
    'evidence:upload',
    'note:internal:assigned',
    'profile:manage',
    'notification:manage',
  ],
  department_operator: [
    'issue:read:public',
    'issue:read:department',
    'issue:classify',
    'issue:assign',
    'issue:update_status',
    'issue:resolve',
    'issue:moderate',
    'issue:report_content',
    'evidence:upload',
    'note:internal',
    'analytics:read:department',
    'profile:manage',
    'notification:manage',
  ],
  supervisor: [
    'issue:read:public',
    'issue:read:department',
    'issue:classify',
    'issue:assign',
    'issue:update_status',
    'issue:resolve',
    'issue:reopen',
    'issue:reassign',
    'issue:merge',
    'issue:verify_resolution',
    'issue:moderate',
    'issue:report_content',
    'evidence:upload',
    'note:internal',
    'analytics:read:department',
    'analytics:read:ward',
    'sla:manage',
    'audit:read:department',
    'profile:manage',
    'notification:manage',
  ],
  city_admin: [
    'issue:read:public',
    'issue:read:city',
    'issue:read:department',
    'issue:classify',
    'issue:assign',
    'issue:update_status',
    'issue:resolve',
    'issue:reopen',
    'issue:reassign',
    'issue:merge',
    'issue:verify_resolution',
    'issue:moderate',
    'issue:report_content',
    'evidence:upload',
    'note:internal',
    'analytics:read:department',
    'analytics:read:ward',
    'analytics:read:city',
    'settings:manage',
    'users:manage',
    'sla:manage',
    'integration:manage',
    'feature_flags:manage',
    'audit:read',
    'profile:manage',
    'notification:manage',
  ],
  platform_admin: [
    'cities:manage',
    'users:manage',
    'audit:read',
    'settings:manage',
    'platform:manage',
    'analytics:read:city',
    'issue:read:city',
    'profile:manage',
    'notification:manage',
  ],
};

export function permissionsForRoles(roles: Role[]): string[] {
  const permissions = new Set<string>();
  for (const role of roles) {
    for (const permission of PERMISSIONS[role] ?? []) permissions.add(permission);
  }
  return [...permissions].sort();
}

export function hasPermission(permissions: string[], permission: string): boolean {
  return permissions.includes(permission);
}

export function hasAnyPermission(permissions: string[], required: string[]): boolean {
  return required.some((permission) => permissions.includes(permission));
}

export function assertPermission(permissions: string[], permission: string): void {
  if (!hasPermission(permissions, permission)) throw new ForbiddenError();
}

export function assertAnyPermission(permissions: string[], required: string[]): void {
  if (!hasAnyPermission(permissions, required)) throw new ForbiddenError();
}

export function isStaffRole(role: Role): boolean {
  return ['field_worker', 'department_operator', 'supervisor', 'city_admin', 'platform_admin'].includes(role);
}

export function isCityStaffRole(role: Role): boolean {
  return ['department_operator', 'supervisor', 'city_admin', 'platform_admin'].includes(role);
}

export function isAdminRole(role: Role): boolean {
  return ['city_admin', 'platform_admin'].includes(role);
}

export function isFieldRole(role: Role): boolean {
  return role === 'field_worker';
}

export function isCommunityRole(role: Role): boolean {
  return role === 'community_contributor';
}

export function roleLabel(role: Role): string {
  const labels: Record<Role, string> = {
    citizen: 'Citizen',
    community_contributor: 'Community contributor',
    field_worker: 'Field worker',
    department_operator: 'Department operator',
    supervisor: 'Supervisor',
    city_admin: 'City administrator',
    platform_admin: 'Platform administrator',
  };
  return labels[role];
}
