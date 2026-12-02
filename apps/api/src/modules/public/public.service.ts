import mongoose from 'mongoose';
import type { PublicCitySummary } from '@civicpulse/contracts';
import { env } from '../../config/env';
import { NotFoundError, ValidationError } from '../../common/errors/AppError';
import { asRecord } from '../../common/utils/lean';
import { OPEN_STATUSES } from '../../domain/issueWorkflow';
import { Category, City, Issue, Ward } from '../../models';
import { toIssueSummary } from '../issues/issue.mapper';
import { resolvePublicCitySummary } from '../issues/issue.service';
import { publicCityConfig, toCategoryDto, toWardDto } from './public.mapper';

export async function listPublicCities() {
  const cities = await City.find({ isActive: true }).select('name slug state country supportedLanguages isDemo center').sort({ name: 1 }).lean();
  return cities.map((city) => ({
    id: String(city._id),
    name: city.name,
    slug: city.slug,
    state: city.state,
    country: city.country,
    supportedLanguages: city.supportedLanguages ?? ['en'],
    isDemo: city.isDemo !== false,
  }));
}

async function findCity(slug?: string) {
  const city = await City.findOne({ slug: slug ?? env.DEFAULT_CITY_SLUG, isActive: true }).lean();
  if (!city) throw new NotFoundError('City');
  return city;
}

export async function getPublicCity(slug?: string) {
  const city = await findCity(slug);
  return publicCityConfig(city, env.MAP_STYLE_URL ?? null, env.PUBLIC_LOCATION_PRECISION);
}

export async function getPublicCitySummary(slug?: string): Promise<PublicCitySummary> {
  const city = await findCity(slug);
  const summary = await resolvePublicCitySummary(city.slug);
  return summary as unknown as PublicCitySummary;
}

export async function listPublicCategories(citySlug?: string) {
  const city = await findCity(citySlug);
  const categories = await Category.find({
    isActive: true,
    $or: [{ cityId: city._id }, { cityId: null }],
  })
    .sort({ sortOrder: 1, name: 1 })
    .lean();
  return categories.map(toCategoryDto);
}

export async function listPublicWards(citySlug?: string) {
  const city = await findCity(citySlug);
  const threshold = Math.max(5, city.settings?.publicSuppressionThreshold ?? env.PUBLIC_SUPPRESSION_THRESHOLD);
  const wards = await Ward.find({ cityId: city._id, isActive: true }).sort({ name: 1 }).lean();
  const counts = await Issue.aggregate([
    {
      $match: {
        cityId: city._id,
        moderationStatus: 'visible',
        status: { $ne: 'merged' },
        wardId: { $ne: null },
      },
    },
    { $group: { _id: '$wardId', count: { $sum: 1 } } },
  ]);
  const countByWard = new Map(counts.map((row) => [String(row._id), Number(row.count ?? 0)]));
  return wards.map((ward) => {
    const count = countByWard.get(String(ward._id)) ?? 0;
    return {
      ...toWardDto(ward, count >= threshold ? count : undefined),
      suppressed: count > 0 && count < threshold,
      methodology: 'Ward activity below the suppression threshold is hidden to reduce re-identification risk.',
    };
  });
}

export async function getPublicWardSummary(wardId: string) {
  if (!mongoose.isValidObjectId(wardId)) throw new ValidationError('The ward identifier is invalid.');
  const ward = await Ward.findById(wardId).lean();
  if (!ward || !ward.isActive) throw new NotFoundError('Ward');
  const city = await City.findById(ward.cityId).lean();
  if (!city || !city.isActive) throw new NotFoundError('Ward');
  const threshold = Math.max(5, city.settings?.publicSuppressionThreshold ?? env.PUBLIC_SUPPRESSION_THRESHOLD);
  const base = {
    cityId: city._id,
    wardId: ward._id,
    moderationStatus: 'visible',
    status: { $ne: 'merged' },
    createdAt: { $gte: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) },
  };
  const [totals, byCategory, recent] = await Promise.all([
    Issue.aggregate([
      { $match: base },
      {
        $group: {
          _id: null,
          issues: { $sum: 1 },
          open: { $sum: { $cond: [{ $in: ['$status', OPEN_STATUSES] }, 1, 0] } },
          resolved: { $sum: { $cond: [{ $in: ['$status', ['resolved_verified', 'closed']] }, 1, 0] } },
          overdue: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $ne: ['$sla.resolutionBreachedAt', null] },
                    { $not: [{ $in: ['$status', ['resolved_verified', 'closed']] }] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
    Issue.aggregate([
      { $match: base },
      { $group: { _id: '$categoryId', count: { $sum: 1 } } },
      { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'category' } },
      { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
      { $sort: { count: -1 } },
    ]),
    Issue.find(base)
      .sort({ createdAt: -1 })
      .limit(5)
      .populate([
        { path: 'categoryId', select: 'name nameGu slug icon color' },
        { path: 'wardId', select: 'name code' },
        { path: 'mediaIds', match: { deletedAt: null }, select: '+derivativeKeys.public +derivativeKeys.thumbnail', perDocumentLimit: 1 },
      ] as never)
      .lean(),
  ]);

  const total = totals[0] ?? { issues: 0, open: 0, resolved: 0, overdue: 0 };
  const count = Number(total.issues ?? 0);
  const suppressed = count > 0 && count < threshold;
  const record = asRecord(ward);

  return {
    ward: {
      id: String(ward._id),
      name: ward.name,
      code: ward.code,
      zone: ward.zone ?? null,
      city: { name: city.name, slug: city.slug },
    },
    generatedAt: new Date().toISOString(),
    suppressed,
    suppressionNote: suppressed
      ? `This ward has fewer than ${threshold} reports in the last 365 days, so detailed counts are hidden.`
      : null,
    totals: suppressed
      ? null
      : {
          issues: count,
          open: Number(total.open ?? 0),
          resolved: Number(total.resolved ?? 0),
          overdue: Number(total.overdue ?? 0),
        },
    byCategory: suppressed
      ? []
      : byCategory.map((row) => ({
          key: String(row._id ?? 'uncategorised'),
          label: row.category?.name ?? 'Uncategorised',
          count: Number(row.count ?? 0),
          suppressed: Number(row.count ?? 0) < threshold,
        })),
    recentIssues: suppressed ? [] : recent.map((issue) => toIssueSummary(issue)),
    methodology: {
      period: 'Rolling 365 days',
      boundary: 'Ward assignment uses the configured ward boundary. Boundary data in demo deployments is synthetic.',
      privacy: `Groups with fewer than ${threshold} reports are suppressed. Public pins are generalised.`,
      caveat: 'Report counts reflect voluntary participation and do not prove causation or negligence.',
      wardCode: record['code'] ? String(record['code']) : null,
    },
  };
}
