import type { Role, SessionUser } from '@civicpulse/contracts';
import type { AuthUser } from '../../types/express';
import { asArray, asRecord, booleanValue, idOf, isoDate } from '../../common/utils/lean';
import { permissionsForRoles } from '../../domain/permissions';

export function toSessionUser(user: unknown, cityName?: string | null): SessionUser {
  const record = asRecord(user);
  const roles = asArray<string>(record['roles']).filter(Boolean) as Role[];
  const notificationPreferences = asRecord(record['notificationPreferences']);
  return {
    id: idOf(record) ?? '',
    displayName: String(record['displayName'] ?? ''),
    email: String(record['email'] ?? ''),
    phone: record['phone'] ? String(record['phone']) : null,
    roles,
    cityId: String(record['cityId'] ?? ''),
    ...(cityName ? { cityName } : {}),
    preferredLanguage: String(record['preferredLanguage'] ?? 'en'),
    isVerified: booleanValue(record['isVerified']),
    avatarColor: record['avatarColor'] ? String(record['avatarColor']) : '#0F766E',
    notificationPreferences: {
      inApp: notificationPreferences['inApp'] !== false,
      email: Boolean(notificationPreferences['email']),
      push: Boolean(notificationPreferences['push']),
    },
    permissions: permissionsForRoles(roles),
  };
}

export function toAdminUser(user: unknown): Record<string, unknown> {
  const record = asRecord(user);
  const departmentIds = asArray(record['departmentIds']).map((item) => idOf(item)).filter(Boolean);
  return {
    id: idOf(record) ?? '',
    displayName: String(record['displayName'] ?? ''),
    email: record['email'] ? String(record['email']) : null,
    phone: record['phone'] ? String(record['phone']) : null,
    roles: asArray<string>(record['roles']),
    cityId: idOf(record['cityId']),
    departmentIds,
    preferredLanguage: String(record['preferredLanguage'] ?? 'en'),
    isActive: Boolean(record['isActive']),
    isVerified: Boolean(record['isVerified']),
    lastLoginAt: isoDate(record['lastLoginAt']),
    createdAt: isoDate(record['createdAt']),
    anonymizedAt: isoDate(record['anonymizedAt']),
  };
}

export function toAuthUser(user: unknown): AuthUser {
  const record = asRecord(user);
  const roles = asArray<string>(record['roles']).filter(Boolean) as Role[];
  const prefs = asRecord(record['notificationPreferences']);
  return {
    id: idOf(record) ?? '',
    displayName: String(record['displayName'] ?? ''),
    email: record['email'] ? String(record['email']) : null,
    phone: record['phone'] ? String(record['phone']) : null,
    roles,
    cityId: String(record['cityId'] ?? ''),
    departmentIds: asArray(record['departmentIds']).map((item) => String(item)),
    wardIds: asArray(record['wardIds']).map((item) => String(item)),
    permissions: permissionsForRoles(roles),
    preferredLanguage: (record['preferredLanguage'] ?? 'en') as 'en' | 'gu' | 'hi',
    isVerified: Boolean(record['isVerified']),
    notificationPreferences: {
      inApp: prefs['inApp'] !== false,
      email: Boolean(prefs['email']),
      push: Boolean(prefs['push']),
    },
    sessionFamilyId: String(record['sessionFamilyId'] ?? ''),
  };
}
