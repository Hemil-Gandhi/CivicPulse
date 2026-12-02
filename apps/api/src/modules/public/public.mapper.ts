import type { Category, PublicCitySummary, Ward } from '@civicpulse/contracts';
import { asArray, asRecord, booleanValue, idOf, numberValue } from '../../common/utils/lean';

export function toCategoryDto(category: unknown): Category {
  const record = asRecord(category);
  return {
    id: idOf(record) ?? '',
    name: String(record['name'] ?? ''),
    ...(record['nameGu'] ? { nameGu: String(record['nameGu']) } : {}),
    slug: String(record['slug'] ?? ''),
    ...(record['description'] ? { description: String(record['description']) } : {}),
    icon: String(record['icon'] ?? 'pin'),
    color: String(record['color'] ?? '#0F766E'),
    requiredMedia: booleanValue(record['requiredMedia'], true),
    departmentId: idOf(record['departmentId']),
    isActive: booleanValue(record['isActive'], true),
    sortOrder: numberValue(record['sortOrder']),
    slaPolicyId: idOf(record['defaultSlaPolicyId']),
  };
}

export function toWardDto(ward: unknown, issueCount?: number): Ward {
  const record = asRecord(ward);
  return {
    id: idOf(record) ?? '',
    name: String(record['name'] ?? ''),
    code: String(record['code'] ?? ''),
    ...(record['zone'] ? { zone: String(record['zone']) } : {}),
    ...(typeof issueCount === 'number' ? { issueCount } : {}),
  };
}

export function publicCityConfig(city: unknown, mapStyleUrl: string | null, publicPrecision: number) {
  const record = asRecord(city);
  const settings = asRecord(record['settings']);
  const center = asRecord(record['center']);
  const coordinates = asArray<number>(center['coordinates']);
  return {
    id: idOf(record) ?? '',
    name: String(record['name'] ?? ''),
    slug: String(record['slug'] ?? ''),
    state: String(record['state'] ?? ''),
    country: String(record['country'] ?? 'India'),
    timezone: String(record['timezone'] ?? 'Asia/Kolkata'),
    defaultLanguage: String(record['defaultLanguage'] ?? 'en'),
    supportedLanguages: asArray<string>(record['supportedLanguages']),
    boundary: record['boundary'] ?? null,
    center: {
      type: 'Point' as const,
      coordinates: [Number(coordinates[0] ?? 73.1812), Number(coordinates[1] ?? 22.3072)] as [number, number],
    },
    settings: {
      mapDefaultZoom: numberValue(settings['mapDefaultZoom'], 12),
      verificationWindowDays: numberValue(settings['verificationWindowDays'], 7),
      publicSuppressionThreshold: numberValue(settings['publicSuppressionThreshold'], 5),
      allowAnonymousReports: booleanValue(settings['allowAnonymousReports'], true),
      supportEmail: String(settings['supportEmail'] ?? 'support@civicpulse.local'),
      grievanceContact: String(settings['grievanceContact'] ?? 'grievance@civicpulse.local'),
      slaDemoLabel: String(settings['slaDemoLabel'] ?? 'CivicPulse demonstration target - not an official municipal SLA.'),
    },
    privacy: {
      publicLocationPrecision: publicPrecision,
      note: `Public pins are generalised to roughly ${Math.round(110 * 10 ** (3 - publicPrecision))} m. Exact report locations are restricted to authorised staff and the reporter.`,
    },
    mapStyleUrl,
    isDemo: booleanValue(record['isDemo'], true),
    disclaimer: booleanValue(record['isDemo'], true)
      ? 'Demonstration environment with synthetic data. This is not an official municipal service unless a participating authority has approved it.'
      : null,
  };
}

export type PublicCityConfig = ReturnType<typeof publicCityConfig>;

export function assertPublicSummary(summary: PublicCitySummary): PublicCitySummary {
  return summary;
}
