import mongoose from 'mongoose';
import type { AnalyticsOverview, BreakdownItem } from '@civicpulse/contracts';
import type { AuthUser } from '../../types/express';
import { env } from '../../config/env';
import { ForbiddenError } from '../../common/errors/AppError';
import { OPEN_STATUSES, RESOLVED_STATUSES } from '../../domain/issueWorkflow';
import { Category, Issue, Observation } from '../../models';

export interface AnalyticsQuery {
  periodDays: number;
  departmentId?: string;
  wardId?: string;
}

const RESOLVED_FINAL = ['resolved_verified', 'closed'];

function periodStart(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

async function scopeMatch(user: AuthUser, query: AnalyticsQuery): Promise<Record<string, any>> {
  const match: Record<string, any> = {
    cityId: new mongoose.Types.ObjectId(user.cityId),
    createdAt: { $gte: periodStart(query.periodDays) },
    status: { $ne: 'merged' },
    moderationStatus: 'visible',
  };
  if (query.wardId) match['wardId'] = new mongoose.Types.ObjectId(query.wardId);

  if (user.roles.includes('city_admin') || user.roles.includes('supervisor') || user.roles.includes('platform_admin')) {
    if (query.departmentId) match['assignedDepartmentId'] = new mongoose.Types.ObjectId(query.departmentId);
    return match;
  }
  if (user.roles.includes('department_operator')) {
    const departmentIds = query.departmentId
      ? user.departmentIds.filter((id) => id === query.departmentId)
      : user.departmentIds;
    if (departmentIds.length === 0) throw new ForbiddenError('You do not have access to this department.');
    const categories = await Category.find({
      departmentId: { $in: departmentIds.map((id) => new mongoose.Types.ObjectId(id)) },
    })
      .select('_id')
      .lean();
    const or: Record<string, unknown>[] = [
      { assignedDepartmentId: { $in: departmentIds.map((id) => new mongoose.Types.ObjectId(id)) } },
    ];
    if (categories.length > 0) {
      or.push({ assignedDepartmentId: null, categoryId: { $in: categories.map((category) => category._id) } });
    }
    match['$or'] = or;
    return match;
  }
  throw new ForbiddenError('Analytics access is limited to authorised staff.');
}

function percentage(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.round((numerator / denominator) * 1000) / 1000;
}

function roundHours(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
}

export async function analyticsOverview(user: AuthUser, query: AnalyticsQuery): Promise<AnalyticsOverview> {
  const match = await scopeMatch(user, query);
  const [totalsRows, ackMedian, resolutionMedian, participation, observations, mergedCount] = await Promise.all([
    Issue.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          issues: { $sum: 1 },
          open: { $sum: { $cond: [{ $in: ['$status', OPEN_STATUSES] }, 1, 0] } },
          resolved: { $sum: { $cond: [{ $in: ['$status', RESOLVED_FINAL] }, 1, 0] } },
          verifiedResolutions: { $sum: { $cond: [{ $eq: ['$status', 'resolved_verified'] }, 1, 0] } },
          overdue: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $ne: ['$sla.resolutionBreachedAt', null] },
                    { $not: [{ $in: ['$status', RESOLVED_FINAL] }] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          unassigned: { $sum: { $cond: [{ $eq: ['$assignedTo', null] }, 1, 0] } },
          reopened: { $sum: { $cond: [{ $gt: ['$reopenCount', 0] }, 1, 0] } },
          withDue: { $sum: { $cond: [{ $ne: ['$sla.resolutionDueAt', null] }, 1, 0] } },
          resolutionMet: { $sum: { $cond: [{ $ne: ['$sla.resolutionMetAt', null] }, 1, 0] } },
          resolutionOnTime: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $ne: ['$sla.resolutionMetAt', null] },
                    { $ne: ['$sla.resolutionDueAt', null] },
                    { $lte: ['$sla.resolutionMetAt', '$sla.resolutionDueAt'] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          ackOnTime: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $ne: ['$sla.acknowledgementMetAt', null] },
                    { $ne: ['$sla.acknowledgementDueAt', null] },
                    { $lte: ['$sla.acknowledgementMetAt', '$sla.acknowledgementDueAt'] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          ackWithDue: { $sum: { $cond: [{ $ne: ['$sla.acknowledgementDueAt', null] }, 1, 0] } },
          reporters: { $addToSet: '$reporterId' },
          confirmations: { $sum: '$confirmationCount' },
        },
      },
    ]),
    Issue.aggregate([
      { $match: { ...match, acknowledgedAt: { $ne: null } } },
      { $project: { hours: { $divide: [{ $subtract: ['$acknowledgedAt', '$submittedAt'] }, 3_600_000] } } },
      { $group: { _id: null, median: { $avg: '$hours' } } },
    ]),
    Issue.aggregate([
      { $match: { ...match, resolvedAt: { $ne: null } } },
      { $project: { hours: { $divide: [{ $subtract: ['$resolvedAt', '$submittedAt'] }, 3_600_000] } } },
      { $group: { _id: null, median: { $avg: '$hours' } } },
    ]),
    Issue.aggregate([
      { $match: match },
      { $group: { _id: null, reporters: { $addToSet: '$reporterId' } } },
      { $project: { count: { $size: '$reporters' } } },
    ]),
    Observation.aggregate([
      {
        $match: {
          cityId: new mongoose.Types.ObjectId(user.cityId),
          createdAt: { $gte: periodStart(query.periodDays) },
          moderationStatus: 'visible',
        },
      },
      {
        $group: {
          _id: null,
          observations: { $sum: 1 },
          confirmations: {
            $sum: { $cond: [{ $in: ['$type', ['confirm', 'still_present']] }, 1, 0] },
          },
        },
      },
    ]),
    Issue.countDocuments({ ...match, status: 'merged' }),
  ]);

  const totals = totalsRows[0] ?? {};
  const issues = Number(totals.issues ?? 0);
  const resolved = Number(totals.resolved ?? 0);
  const withDue = Number(totals.withDue ?? 0);
  const resolutionOnTime = Number(totals.resolutionOnTime ?? 0);
  const ackWithDue = Number(totals.ackWithDue ?? 0);
  const ackOnTime = Number(totals.ackOnTime ?? 0);
  const participationRow = participation[0] ?? {};
  const observationRow = observations[0] ?? {};

  return {
    periodDays: query.periodDays,
    generatedAt: new Date().toISOString(),
    totals: {
      issues,
      open: Number(totals.open ?? 0),
      resolved,
      verifiedResolutions: Number(totals.verifiedResolutions ?? 0),
      overdue: Number(totals.overdue ?? 0),
      unassigned: Number(totals.unassigned ?? 0),
    },
    rates: {
      verifiedResolutionRate: percentage(Number(totals.verifiedResolutions ?? 0), resolved),
      reopenRate: percentage(Number(totals.reopened ?? 0), issues),
      slaComplianceRate:
        withDue > 0
          ? percentage(resolutionOnTime, withDue)
          : ackWithDue > 0
            ? percentage(ackOnTime, ackWithDue)
            : null,
      duplicateReductionRate: percentage(mergedCount, issues + mergedCount),
    },
    medians: {
      timeToAcknowledgementHours: roundHours(ackMedian[0]?.median ?? null),
      timeToResolutionHours: roundHours(resolutionMedian[0]?.median ?? null),
    },
    participation: {
      activeCitizens: Number(participationRow.count ?? 0),
      observations: Number(observationRow.observations ?? 0),
      confirmations: Number(observationRow.confirmations ?? totals.confirmations ?? 0),
    },
  };
}

export async function analyticsByCategory(user: AuthUser, query: AnalyticsQuery): Promise<BreakdownItem[]> {
  const match = await scopeMatch(user, query);
  const rows = await Issue.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$categoryId',
        count: { $sum: 1 },
        open: { $sum: { $cond: [{ $in: ['$status', OPEN_STATUSES] }, 1, 0] } },
        resolved: { $sum: { $cond: [{ $in: ['$status', RESOLVED_FINAL] }, 1, 0] } },
        overdue: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $ne: ['$sla.resolutionBreachedAt', null] },
                  { $not: [{ $in: ['$status', RESOLVED_FINAL] }] },
                ],
              },
              1,
              0,
            ],
          },
        },
        hours: {
          $push: {
            $cond: [
              { $ne: ['$resolvedAt', null] },
              { $divide: [{ $subtract: ['$resolvedAt', '$submittedAt'] }, 3_600_000] },
              '$$REMOVE',
            ],
          },
        },
      },
    },
    { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'category' } },
    { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
    { $sort: { count: -1 } },
  ]);

  return rows.map((row) => {
    const hours = (row.hours as number[]).filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
    return {
      key: String(row._id ?? 'uncategorised'),
      label: row.category?.name ?? 'Uncategorised',
      count: Number(row.count ?? 0),
      open: Number(row.open ?? 0),
      resolved: Number(row.resolved ?? 0),
      overdue: Number(row.overdue ?? 0),
      medianResolutionHours: hours.length > 0 ? roundHours(hours[Math.floor(hours.length / 2)] ?? null) : null,
    };
  });
}

export async function analyticsByWard(user: AuthUser, query: AnalyticsQuery): Promise<BreakdownItem[]> {
  const match = await scopeMatch(user, query);
  const rows = await Issue.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$wardId',
        count: { $sum: 1 },
        open: { $sum: { $cond: [{ $in: ['$status', OPEN_STATUSES] }, 1, 0] } },
        resolved: { $sum: { $cond: [{ $in: ['$status', RESOLVED_FINAL] }, 1, 0] } },
        overdue: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $ne: ['$sla.resolutionBreachedAt', null] },
                  { $not: [{ $in: ['$status', RESOLVED_FINAL] }] },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
    { $lookup: { from: 'wards', localField: '_id', foreignField: '_id', as: 'ward' } },
    { $unwind: { path: '$ward', preserveNullAndEmptyArrays: true } },
    { $sort: { count: -1 } },
  ]);

  return rows.map((row) => ({
    key: String(row._id ?? 'unassigned'),
    label: row.ward?.name ?? 'Unassigned ward',
    count: Number(row.count ?? 0),
    open: Number(row.open ?? 0),
    resolved: Number(row.resolved ?? 0),
    overdue: Number(row.overdue ?? 0),
  }));
}

export async function analyticsSla(user: AuthUser, query: AnalyticsQuery) {
  const match = await scopeMatch(user, query);
  const rows = await Issue.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$priority',
        total: { $sum: 1 },
        ackDue: { $sum: { $cond: [{ $ne: ['$sla.acknowledgementDueAt', null] }, 1, 0] } },
        ackBreached: { $sum: { $cond: [{ $ne: ['$sla.acknowledgementBreachedAt', null] }, 1, 0] } },
        resolutionDue: { $sum: { $cond: [{ $ne: ['$sla.resolutionDueAt', null] }, 1, 0] } },
        resolutionBreached: { $sum: { $cond: [{ $ne: ['$sla.resolutionBreachedAt', null] }, 1, 0] } },
        resolvedOnTime: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $ne: ['$sla.resolutionMetAt', null] },
                  { $ne: ['$sla.resolutionDueAt', null] },
                  { $lte: ['$sla.resolutionMetAt', '$sla.resolutionDueAt'] },
                ],
              },
              1,
              0,
            ],
          },
        },
        paused: { $sum: { $cond: [{ $ne: ['$sla.pausedAt', null] }, 1, 0] } },
        escalated: { $sum: { $cond: [{ $gt: ['$sla.escalatedLevel', 0] }, 1, 0] } },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  const byPriority = rows.map((row) => ({
    priority: String(row._id ?? 'normal'),
    total: Number(row.total ?? 0),
    ackDue: Number(row.ackDue ?? 0),
    ackBreached: Number(row.ackBreached ?? 0),
    resolutionDue: Number(row.resolutionDue ?? 0),
    resolutionBreached: Number(row.resolutionBreached ?? 0),
    resolvedOnTime: Number(row.resolvedOnTime ?? 0),
    paused: Number(row.paused ?? 0),
    escalated: Number(row.escalated ?? 0),
    complianceRate: percentage(Number(row.resolvedOnTime ?? 0), Number(row.resolutionDue ?? 0)),
  }));

  const totals = byPriority.reduce(
    (acc, row) => ({
      total: acc.total + row.total,
      ackDue: acc.ackDue + row.ackDue,
      ackBreached: acc.ackBreached + row.ackBreached,
      resolutionDue: acc.resolutionDue + row.resolutionDue,
      resolutionBreached: acc.resolutionBreached + row.resolutionBreached,
      resolvedOnTime: acc.resolvedOnTime + row.resolvedOnTime,
      escalated: acc.escalated + row.escalated,
    }),
    { total: 0, ackDue: 0, ackBreached: 0, resolutionDue: 0, resolutionBreached: 0, resolvedOnTime: 0, escalated: 0 },
  );

  return {
    periodDays: query.periodDays,
    generatedAt: new Date().toISOString(),
    demoLabel: 'CivicPulse demonstration targets - not official municipal SLAs.',
    totals: {
      ...totals,
      ackComplianceRate: percentage(totals.ackDue - totals.ackBreached, totals.ackDue),
      resolutionComplianceRate: percentage(totals.resolvedOnTime, totals.resolutionDue),
    },
    byPriority,
  };
}

export async function analyticsHotspots(user: AuthUser, query: AnalyticsQuery) {
  const match = await scopeMatch(user, query);
  const rows = await Issue.aggregate([
    { $match: { ...match, status: { $in: OPEN_STATUSES } } },
    {
      $group: {
        _id: {
          lng: { $round: [{ $arrayElemAt: ['$publicLocation.coordinates', 0] }, 3] },
          lat: { $round: [{ $arrayElemAt: ['$publicLocation.coordinates', 1] }, 3] },
        },
        count: { $sum: 1 },
        overdue: { $sum: { $cond: [{ $ne: ['$sla.resolutionBreachedAt', null] }, 1, 0] } },
        categories: { $addToSet: '$categoryId' },
        references: { $push: '$referenceCode' },
      },
    },
    { $match: { count: { $gte: 3 } } },
    { $sort: { count: -1 } },
    { $limit: 40 },
    { $lookup: { from: 'categories', localField: 'categories', foreignField: '_id', as: 'categoryDocs' } },
  ]);

  return rows.map((row) => ({
    cell: `${row._id?.lat ?? 0},${row._id?.lng ?? 0}`,
    location: { type: 'Point' as const, coordinates: [Number(row._id?.lng ?? 0), Number(row._id?.lat ?? 0)] as [number, number] },
    count: Number(row.count ?? 0),
    overdue: Number(row.overdue ?? 0),
    categories: (row.categoryDocs ?? []).map((category: Record<string, any>) => ({
      id: String(category._id),
      name: String(category.name),
    })),
    sampleReferences: (row.references as string[]).slice(0, 5),
    approximate: true,
    note: 'Hotspots use privacy-generalised public coordinates rounded to roughly 100 m. They are descriptive, not proof of causation.',
  }));
}

export async function analyticsRepeatIssues(user: AuthUser, query: AnalyticsQuery) {
  const match = await scopeMatch(user, query);
  const rows = await Issue.aggregate([
    { $match: match },
    {
      $group: {
        _id: {
          categoryId: '$categoryId',
          lng: { $round: [{ $arrayElemAt: ['$publicLocation.coordinates', 0] }, 3] },
          lat: { $round: [{ $arrayElemAt: ['$publicLocation.coordinates', 1] }, 3] },
        },
        count: { $sum: 1 },
        open: { $sum: { $cond: [{ $in: ['$status', OPEN_STATUSES] }, 1, 0] } },
        references: { $push: '$referenceCode' },
        lastReportedAt: { $max: '$createdAt' },
      },
    },
    { $match: { count: { $gte: 3 } } },
    { $sort: { count: -1 } },
    { $limit: 40 },
    { $lookup: { from: 'categories', localField: '_id.categoryId', foreignField: '_id', as: 'category' } },
    { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
  ]);

  return rows.map((row) => ({
    category: { id: String(row._id?.categoryId ?? ''), name: row.category?.name ?? 'Uncategorised' },
    location: {
      type: 'Point' as const,
      coordinates: [Number(row._id?.lng ?? 0), Number(row._id?.lat ?? 0)] as [number, number],
    },
    count: Number(row.count ?? 0),
    open: Number(row.open ?? 0),
    sampleReferences: (row.references as string[]).slice(0, 5),
    lastReportedAt: row.lastReportedAt ? new Date(row.lastReportedAt).toISOString() : null,
    approximate: true,
    note: 'Repeat-issue detection groups reports by category and privacy-generalised location. Inspect the reports before treating them as one underlying defect.',
  }));
}

export async function analyticsTrends(user: AuthUser, query: AnalyticsQuery) {
  const match = await scopeMatch(user, query);
  const since = periodStart(query.periodDays);
  const [created, resolved] = await Promise.all([
    Issue.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
          created: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Issue.aggregate([
      { $match: { ...match, resolvedAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$resolvedAt', timezone: 'Asia/Kolkata' } },
          resolved: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);
  const map = new Map<string, { date: string; created: number; resolved: number }>();
  for (let i = 0; i < query.periodDays; i += 1) {
    const date = new Date(Date.now() - (query.periodDays - 1 - i) * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    map.set(date, { date, created: 0, resolved: 0 });
  }
  for (const row of created) {
    const key = String(row._id);
    const entry = map.get(key);
    if (entry) entry.created = Number(row.created ?? 0);
  }
  for (const row of resolved) {
    const key = String(row._id);
    const entry = map.get(key);
    if (entry) entry.resolved = Number(row.resolved ?? 0);
  }
  return {
    periodDays: query.periodDays,
    generatedAt: new Date().toISOString(),
    series: [...map.values()],
    note: 'Daily counts in Asia/Kolkata. A rise in reports can reflect improved participation rather than worsening conditions.',
    suppressionThreshold: env.PUBLIC_SUPPRESSION_THRESHOLD,
  };
}
