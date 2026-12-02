import mongoose from 'mongoose';
import type { IssueDetail, IssueStatus, IssueSummary, Paginated, ObservationType } from '@civicpulse/contracts';
import type { AuthUser } from '../../types/express';
import { env } from '../../config/env';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../common/errors/AppError';
import { cleanMultiline, cleanText, publicDisplayName } from '../../common/utils/sanitize';
import { scanPersonalInfo, redactPersonalInfo } from '../../common/utils/personalInfo';
import {
  bboxAreaKm2,
  bboxPolygon,
  distanceMeters,
  generaliseCoordinates,
  parseBbox,
  pointInPolygon,
} from '../../common/utils/geo';
import { asRecord } from '../../common/utils/lean';
import {
  addWorkingMinutes,
  computeSlaDeadlines,
  DEFAULT_WORKING_CALENDAR,
} from '../../domain/sla';
import { duplicateScore, textSimilarity } from '../../domain/duplicates';
import {
  ISSUE_STATUSES,
  OPEN_STATUSES,
  RESOLVED_STATUSES,
  isOpenStatus,
} from '../../domain/issueWorkflow';
import {
  Category,
  City,
  Department,
  Follow,
  Issue,
  IssueEvent,
  Media,
  ModerationCase,
  Observation,
  SlaPolicy,
  Ward,
  Assignment,
  DuplicateDecision,
  User,
  nextSequence,
} from '../../models';
import { addIssueEvent } from '../../services/issueEvent.service';
import { notifyStaffRoles, notifyUsers } from '../../services/notification.service';
import { enqueueJob } from '../../services/queue.service';
import { recordAudit } from '../../services/audit.service';
import { attachMediaToIssue, validateMediaOwnership } from '../media/media.service';
import { toMediaDtoList } from '../media/media.mapper';
import {
  reporterDto,
  toIssueSummary,
  toObservationDto,
  toTimelineEvent,
} from './issue.mapper';
import type { CreateIssueInput, ListIssuesQuery, ObservationInput, UpdateIssueInput } from './issue.schemas';

const POPULATE_PATHS = [
  { path: 'categoryId', select: 'name nameGu slug icon color' },
  { path: 'wardId', select: 'name code' },
  { path: 'assignedDepartmentId', select: 'name' },
  { path: 'mediaIds', match: { deletedAt: null }, select: '+derivativeKeys.public +derivativeKeys.thumbnail', perDocumentLimit: 1 },
  { path: 'completionMediaIds', match: { deletedAt: null }, select: '+derivativeKeys.public +derivativeKeys.thumbnail' },
  { path: 'reporterId', select: 'displayName isVerified anonymizedAt' },
];

const DETAIL_POPULATE_PATHS = [
  { path: 'categoryId', select: 'name nameGu slug icon color' },
  { path: 'wardId', select: 'name code' },
  { path: 'assignedDepartmentId', select: 'name' },
  { path: 'mediaIds', match: { deletedAt: null }, select: '+derivativeKeys.public +derivativeKeys.thumbnail' },
  { path: 'completionMediaIds', match: { deletedAt: null }, select: '+derivativeKeys.public +derivativeKeys.thumbnail' },
  { path: 'reporterId', select: 'displayName isVerified anonymizedAt' },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseStatusFilter(value?: string): IssueStatus[] | undefined {
  if (!value) return undefined;
  const parts = value
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0 || parts.includes('all')) return undefined;
  const statuses = new Set<IssueStatus>();
  for (const part of parts) {
    if (part === 'open') {
      for (const status of OPEN_STATUSES) statuses.add(status);
    } else if (part === 'resolved') {
      for (const status of RESOLVED_STATUSES) statuses.add(status);
    } else if (ISSUE_STATUSES.includes(part as IssueStatus)) {
      statuses.add(part as IssueStatus);
    } else {
      throw new ValidationError(`Unknown status filter: ${part}`);
    }
  }
  return [...statuses];
}

function decodeCursor(cursor?: string): { createdAt: Date; id: string } | null {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as Record<string, unknown>;
    const createdAt = new Date(String(parsed['createdAt']));
    const id = String(parsed['id'] ?? '');
    if (Number.isNaN(createdAt.getTime()) || !mongoose.isValidObjectId(id)) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

function encodeCursor(issue: Record<string, any>): string {
  return Buffer.from(
    JSON.stringify({ createdAt: issue.createdAt, id: String(issue._id) }),
    'utf8',
  ).toString('base64url');
}

async function cityForUser(user: AuthUser) {
  const city = await City.findById(user.cityId);
  if (!city || !city.isActive) throw new NotFoundError('City');
  return city;
}

function cityContains(city: unknown, coordinates: [number, number]): boolean {
  const record = asRecord(city);
  const boundary = asRecord(record['boundary']);
  const boundaryCoordinates = boundary['coordinates'];
  const polygon = Array.isArray(boundaryCoordinates)
    ? (boundaryCoordinates[0] as Array<[number, number]> | undefined)
    : undefined;
  if (!polygon || !Array.isArray(polygon)) return false;
  return pointInPolygon(coordinates, polygon);
}

function generateTitle(categoryName: string, landmark: string | undefined, description: string): string {
  const safeLandmark = landmark?.trim();
  if (safeLandmark) return `${categoryName} near ${safeLandmark}`.slice(0, 160);
  const firstSentence = description.split(/[.!?\n]/)[0]?.trim() ?? '';
  if (firstSentence.length >= 12) return `${categoryName}: ${firstSentence}`.slice(0, 160);
  return `${categoryName} reported`.slice(0, 160);
}

async function resolveWard(cityId: string, coordinates: [number, number]): Promise<string | null> {
  const ward = await Ward.findOne({
    cityId,
    isActive: true,
    boundary: {
      $geoIntersects: {
        $geometry: { type: 'Point', coordinates },
      },
    },
  })
    .select('_id')
    .lean();
  return ward ? String(ward._id) : null;
}

async function resolveSlaSnapshot(cityId: string, categoryId: string, priority: 'low' | 'normal' | 'high' | 'urgent') {
  const now = new Date();
  const common = {
    cityId,
    isActive: true,
    effectiveFrom: { $lte: now },
    $or: [{ effectiveTo: null }, { effectiveTo: { $gt: now } }],
  };
  let policy = await SlaPolicy.findOne({ ...common, categoryId, priority }).sort({ version: -1 });
  if (!policy) policy = await SlaPolicy.findOne({ ...common, categoryId, priority: 'normal' }).sort({ version: -1 });
  if (!policy) policy = await SlaPolicy.findOne({ ...common, categoryId: null, priority }).sort({ version: -1 });
  if (!policy) policy = await SlaPolicy.findOne({ ...common, categoryId: null, priority: 'normal' }).sort({ version: -1 });

  const acknowledgementMinutes = policy?.acknowledgementMinutes ?? 1440;
  const resolutionMinutes = policy?.resolutionMinutes ?? 4320;
  const workingCalendar = policy?.workingCalendar
    ? {
        days: [...(policy.workingCalendar.days ?? DEFAULT_WORKING_CALENDAR.days)],
        startMinute: policy.workingCalendar.startMinute ?? DEFAULT_WORKING_CALENDAR.startMinute,
        endMinute: policy.workingCalendar.endMinute ?? DEFAULT_WORKING_CALENDAR.endMinute,
        timezone: policy.workingCalendar.timezone ?? DEFAULT_WORKING_CALENDAR.timezone,
      }
    : DEFAULT_WORKING_CALENDAR;

  const deadlines = computeSlaDeadlines(now, { acknowledgementMinutes, resolutionMinutes, workingCalendar });
  return {
    policyId: policy?._id ?? null,
    policyName: policy?.name ?? 'CivicPulse default demonstration target',
    policyVersion: policy?.version ?? 1,
    acknowledgementMinutes,
    resolutionMinutes,
    workingCalendar,
    escalationRules: (policy?.escalationRules ?? []).map((rule) => ({
      afterMinutes: rule.afterMinutes,
      toRole: rule.toRole,
    })),
    acknowledgementDueAt: deadlines.acknowledgementDueAt,
    resolutionDueAt: deadlines.resolutionDueAt,
    acknowledgementMetAt: null,
    resolutionMetAt: null,
    acknowledgementBreachedAt: null,
    resolutionBreachedAt: null,
    escalatedLevel: 0,
    lastEscalatedAt: null,
    pausedAt: null,
    pauseReason: null,
    demoLabel: policy?.demoLabel ?? 'CivicPulse demonstration target - not an official municipal SLA.',
  };
}

async function nextReferenceCode(citySlug: string): Promise<string> {
  const prefix = citySlug.replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase() || 'CIV';
  const seq = await nextSequence(`issue:${prefix}`);
  return `CP-${prefix}-${String(seq).padStart(6, '0')}`;
}

function issueVisibilityFilter(): Record<string, unknown> {
  return { moderationStatus: 'visible', status: { $ne: 'merged' } };
}

function buildPublicFilter(query: ListIssuesQuery): Record<string, unknown> {
  const filter: Record<string, unknown> = { ...issueVisibilityFilter() };
  if (query.categoryId) filter['categoryId'] = query.categoryId;
  if (query.wardId) filter['wardId'] = query.wardId;
  if (query.priority) filter['priority'] = query.priority;
  const statuses = parseStatusFilter(query.status);
  if (statuses && statuses.length > 0) filter['status'] = { $in: statuses };
  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), 'i');
    filter['$or'] = [{ title: regex }, { descriptionPublic: regex }, { referenceCode: regex }, { landmark: regex }];
  }
  if (query.dateFrom || query.dateTo) {
    filter['createdAt'] = {
      ...(query.dateFrom ? { $gte: query.dateFrom } : {}),
      ...(query.dateTo ? { $lte: query.dateTo } : {}),
    };
  }
  return filter;
}

async function followSetFor(viewer: AuthUser | undefined, issueIds: string[]): Promise<Set<string>> {
  if (!viewer || issueIds.length === 0) return new Set();
  const follows = await Follow.find({ userId: viewer.id, issueId: { $in: issueIds } }).select('issueId').lean();
  return new Set(follows.map((follow) => String(follow.issueId)));
}

export interface IssueListResult extends Paginated<IssueSummary> {
  definitions: Record<string, string>;
}

export async function listPublicIssues(query: ListIssuesQuery, viewer?: AuthUser): Promise<IssueListResult> {
  const filter = buildPublicFilter(query);
  const page = query.page;
  const pageSize = query.pageSize;
  const useGeo = typeof query.lat === 'number' && typeof query.lng === 'number';
  const cursor = query.sort === 'recent' ? decodeCursor(query.cursor) : null;

  if (cursor) {
    filter['$and'] = [
      ...((filter['$and'] as unknown[]) ?? []),
      {
        $or: [
          { createdAt: { $lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, _id: { $lt: new mongoose.Types.ObjectId(cursor.id) } },
        ],
      },
    ];
  }

  let docs: Array<Record<string, any>> = [];
  let total = 0;

  if (useGeo) {
    const geoNear = {
      $geoNear: {
        near: { type: 'Point', coordinates: [query.lng, query.lat] },
        distanceField: 'distanceMeters',
        maxDistance: query.radius,
        query: filter,
        spherical: true,
        key: 'publicLocation',
      },
    };
    const sort: Record<string, 1 | -1> =
      query.sort === 'oldest' ? { createdAt: 1 } : query.sort === 'confirmations' ? { confirmationCount: -1 } : query.sort === 'nearest' ? {} : { createdAt: -1 };
    const pipeline: Record<string, unknown>[] = [geoNear];
    if (Object.keys(sort).length > 0) pipeline.push({ $sort: sort });
    pipeline.push({ $skip: (page - 1) * pageSize }, { $limit: pageSize });
    docs = await Issue.aggregate(pipeline as never);
    const countResult = await Issue.aggregate([geoNear, { $count: 'count' }] as never);
    total = Number(countResult[0]?.['count'] ?? 0);
    docs = await Issue.populate(docs as never, POPULATE_PATHS as never);
  } else {
    const sort: Record<string, 1 | -1> =
      query.sort === 'oldest' ? { createdAt: 1 } : query.sort === 'confirmations' ? { confirmationCount: -1 } : { createdAt: -1 };
    const skip = cursor ? 0 : (page - 1) * pageSize;
    docs = await Issue.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(pageSize)
      .populate(POPULATE_PATHS as never)
      .lean();
    total = await Issue.countDocuments(filter);
  }

  const ids = docs.map((doc) => String(doc['_id']));
  const followed = await followSetFor(viewer, ids);
  const items = docs.map((doc) =>
    toIssueSummary(doc, {
      viewer,
      followedIssueIds: followed,
      distanceMeters: typeof doc['distanceMeters'] === 'number' ? doc['distanceMeters'] : undefined,
    }),
  );

  const last = docs[docs.length - 1];
  const nextCursor =
    query.sort === 'recent' && last && docs.length === pageSize ? encodeCursor(last) : null;

  return {
    items,
    total,
    page,
    pageSize,
    nextCursor,
    definitions: {
      total: 'Reports matching the selected filters and visible to the public.',
      distance: 'Distance is measured from the generalised public pin, not an exact home location.',
    },
  };
}

export async function getNearbyIssues(
  input: { lat: number; lng: number; radius: number; limit: number; includeResolved: boolean },
  viewer?: AuthUser,
): Promise<IssueSummary[]> {
  const query: ListIssuesQuery = {
    page: 1,
    pageSize: input.limit,
    radius: input.radius,
    lat: input.lat,
    lng: input.lng,
    sort: 'nearest',
    ...(input.includeResolved ? { status: 'all' } : { status: 'open' }),
  };
  const result = await listPublicIssues(query, viewer);
  return result.items;
}

export async function getMapIssues(
  input: { bbox: string; categoryId?: string; status?: string; limit: number },
  viewer?: AuthUser,
): Promise<{ type: 'FeatureCollection'; features: Array<Record<string, unknown>>; coverageNote: string }> {
  const bbox = parseBbox(input.bbox);
  if (!bbox) throw new ValidationError('The map viewport is invalid.');
  if (bboxAreaKm2(bbox) > 250) throw new ValidationError('Zoom in further to load map issues (viewport too large).');

  const filter: Record<string, unknown> = {
    ...issueVisibilityFilter(),
    publicLocation: { $geoWithin: { $box: [[bbox.west, bbox.south], [bbox.east, bbox.north]] } },
  };
  if (input.categoryId) filter['categoryId'] = input.categoryId;
  const statuses = parseStatusFilter(input.status);
  if (statuses && statuses.length > 0) filter['status'] = { $in: statuses };

  const docs = await Issue.find(filter)
    .sort({ createdAt: -1 })
    .limit(input.limit)
    .populate([
      { path: 'categoryId', select: 'name nameGu slug icon color' },
      { path: 'wardId', select: 'name code' },
      { path: 'mediaIds', match: { deletedAt: null }, select: '+derivativeKeys.public +derivativeKeys.thumbnail', perDocumentLimit: 1 },
    ] as never)
    .lean();
  const ids = docs.map((doc) => String(doc._id));
  const followed = await followSetFor(viewer, ids);
  const features = docs.map((doc) => {
    const summary = toIssueSummary(doc, { viewer, followedIssueIds: followed });
    return {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: summary.location.coordinates },
      properties: summary,
    };
  });
  return {
    type: 'FeatureCollection',
    features,
    coverageNote:
      'Pins are privacy-generalised to roughly 100 m and limited to the current viewport. Results are capped at the requested limit.',
  };
}

export async function findDuplicateCandidates(
  input: { lat: number; lng: number; categoryId: string; description?: string; radius: number },
  viewer?: AuthUser,
): Promise<Array<IssueSummary & { duplicateScore: number; duplicateReasons: string[]; suggest: boolean }>> {
  const cityId = viewer?.cityId;
  if (!cityId) throw new ForbiddenError();
  const pipeline: Record<string, unknown>[] = [
    {
      $geoNear: {
        near: { type: 'Point', coordinates: [input.lng, input.lat] },
        distanceField: 'distanceMeters',
        maxDistance: input.radius,
        query: {
          cityId: new mongoose.Types.ObjectId(cityId),
          categoryId: new mongoose.Types.ObjectId(input.categoryId),
          status: { $in: OPEN_STATUSES },
          moderationStatus: 'visible',
        },
        spherical: true,
        key: 'location',
      },
    },
    { $limit: 20 },
  ];
  let docs = await Issue.aggregate(pipeline as never);
  docs = await Issue.populate(docs as never, POPULATE_PATHS as never);
  const now = Date.now();
  const scored = docs
    .map((doc) => {
      const hoursApart = Math.abs(now - new Date(String(doc['createdAt'])).getTime()) / 3_600_000;
      const similarity = input.description ? textSimilarity(input.description, String(doc['description'] ?? '')) : 0;
      const score = duplicateScore({
        distanceMeters: Number(doc['distanceMeters'] ?? 0),
        sameCategory: true,
        textSimilarity: similarity,
        hoursApart,
      });
      return { doc, ...score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const ids = scored.map((item) => String(item.doc['_id']));
  const followed = await followSetFor(viewer, ids);
  return scored.map((item) => ({
    ...toIssueSummary(item.doc, {
      viewer,
      followedIssueIds: followed,
      distanceMeters: Number(item.doc['distanceMeters'] ?? 0),
    }),
    duplicateScore: item.score,
    duplicateReasons: item.reasons,
    suggest: item.suggest,
  }));
}

export async function createIssueReport(
  input: CreateIssueInput,
  user: AuthUser,
  context: { source?: 'web' | 'pwa' | 'api' } = {},
): Promise<IssueDetail & { linked?: boolean }> {
  const city = await cityForUser(user);
  const coordinates: [number, number] = [input.location.coordinates[0], input.location.coordinates[1]];
  if (!cityContains(city, coordinates)) {
    throw new ValidationError(
      'This location is outside the configured pilot area. Choose a point inside the city boundary or contact the city team.',
    );
  }

  const category = await Category.findOne({
    _id: input.categoryId,
    isActive: true,
    $or: [{ cityId: user.cityId }, { cityId: null }],
  });
  if (!category) throw new ValidationError('The selected category is not available in this city.');

  if (input.linkToIssueId) {
    const target = await Issue.findOne({
      _id: input.linkToIssueId,
      cityId: user.cityId,
      status: { $in: OPEN_STATUSES },
      moderationStatus: 'visible',
    });
    if (!target) throw new ValidationError('The selected issue is not open for new observations.');
    if (String(target.categoryId) !== input.categoryId) {
      throw new ValidationError('Choose an existing issue in the same category.');
    }
    await validateMediaOwnership(input.mediaIds, user.id, user.cityId, String(target._id));
    const description = input.description ? cleanMultiline(input.description, 2000) : null;
    const observation = await Observation.create({
      issueId: target._id,
      cityId: target.cityId,
      userId: user.id,
      type: 'additional_context',
      description,
      mediaIds: [],
      isVerifiedContributor: user.roles.includes('community_contributor'),
    });
    await attachMediaToIssue({
      mediaIds: input.mediaIds,
      userId: user.id,
      cityId: user.cityId,
      issueId: String(target._id),
      stage: 'observation',
    });
    if (input.mediaIds.length > 0) {
      await Observation.updateOne({ _id: observation._id }, { $set: { mediaIds: input.mediaIds } });
    }
    await Issue.updateOne(
      { _id: target._id },
      { $inc: { observationCount: 1 }, $set: { lastActivityAt: new Date() } },
    );
    await addIssueEvent({
      issueId: String(target._id),
      cityId: String(target.cityId),
      eventType: 'observation_added',
      actor: user,
      publicNote: 'A resident added evidence to this existing report instead of creating a duplicate.',
      source: 'citizen',
    });
    await DuplicateDecision.create({
      cityId: target.cityId,
      issueId: target._id,
      candidateIssueId: target._id,
      decision: 'linked',
      decidedBy: user.id,
      decidedByRole: user.roles[0] ?? 'citizen',
      note: 'Reporter linked evidence to an existing issue during report creation.',
    });
    const followers = await Follow.find({ issueId: target._id }).select('userId').lean();
    await notifyUsers(
      [String(target.reporterId), ...followers.map((follow) => String(follow.userId))],
      {
        type: 'neighbourhood_update',
        title: `New evidence on ${target.referenceCode}`,
        body: `A resident added evidence to "${target.title}".`,
        cityId: String(target.cityId),
        issueId: String(target._id),
        data: { issueId: String(target._id), referenceCode: target.referenceCode },
      },
    );
    const detail = await getIssueDetail(String(target._id), user, { staffAccess: false, includeInternal: false });
    return { ...detail, linked: true };
  }

  if (category.requiredMedia && input.mediaIds.length === 0) {
    throw new ValidationError('This category requires at least one photo or short video.');
  }
  await validateMediaOwnership(input.mediaIds, user.id, user.cityId);

  const description = cleanMultiline(input.description, 5000);
  const findings = scanPersonalInfo(description);
  const rawTitle = input.title ? cleanText(input.title, 160) : generateTitle(category.name, input.landmark, description);
  const title = env.PERSONAL_INFO_REDACTION && findings.length > 0 ? redactPersonalInfo(rawTitle) : rawTitle;
  const descriptionPublic =
    env.PERSONAL_INFO_REDACTION && findings.length > 0 ? redactPersonalInfo(description) : description;
  const wardId = await resolveWard(user.cityId, coordinates);
  const sla = await resolveSlaSnapshot(user.cityId, String(category._id), 'normal');
  const referenceCode = await nextReferenceCode(city.slug);

  const issue = await Issue.create({
    referenceCode,
    cityId: user.cityId,
    wardId,
    categoryId: category._id,
    reporterId: user.id,
    reporterAnonymous: input.anonymousDisplay,
    title,
    description,
    descriptionPublic,
    containsPersonalInfo: findings.length > 0,
    personalInfoTypes: [...new Set(findings.map((finding) => finding.type))],
    status: 'submitted',
    priority: 'normal',
    priorityReason: null,
    location: { type: 'Point', coordinates },
    publicLocation: {
      type: 'Point',
      coordinates: generaliseCoordinates(coordinates, env.PUBLIC_LOCATION_PRECISION),
    },
    locationSource: input.location.source,
    landmark: input.landmark ?? null,
    crossStreet: input.crossStreet ?? null,
    accessibilityImpact: input.accessibilityImpact,
    isRecurring: input.isRecurring,
    mediaIds: [],
    completionMediaIds: [],
    relatedIssueIds: [],
    sla,
    verification: {
      citizenConfirmed: 0,
      citizenChallenged: 0,
      reporterConfirmed: false,
      windowEndsAt: null,
      supervisorVerifiedBy: null,
      supervisorVerifiedAt: null,
      outcome: 'pending',
    },
    observationCount: 0,
    confirmationCount: 0,
    followCount: 0,
    version: 0,
    submittedAt: new Date(),
    clientSubmittedAt: input.clientSubmittedAt ?? null,
    consentVersion: input.consentVersion,
    consentAcceptedAt: new Date(),
    lastActivityAt: new Date(),
    source: context.source ?? 'web',
  });

  try {
    await attachMediaToIssue({
      mediaIds: input.mediaIds,
      userId: user.id,
      cityId: user.cityId,
      issueId: String(issue._id),
      stage: 'report',
    });
    await Issue.updateOne({ _id: issue._id }, { $set: { mediaIds: input.mediaIds } });
  } catch (error) {
    await Issue.deleteOne({ _id: issue._id });
    throw error;
  }

  if (input.duplicateOf) {
    const candidate = await Issue.findOne({
      _id: input.duplicateOf,
      cityId: user.cityId,
      moderationStatus: 'visible',
    })
      .select('_id referenceCode')
      .lean();
    if (candidate) {
      await Issue.updateOne({ _id: issue._id }, { $addToSet: { relatedIssueIds: candidate._id } });
      await DuplicateDecision.create({
        cityId: user.cityId,
        issueId: issue._id,
        candidateIssueId: candidate._id,
        decision: input.duplicateDecision === 'separate' ? 'separate' : 'separate',
        decidedBy: user.id,
        decidedByRole: user.roles[0] ?? 'citizen',
        note: 'Reporter reviewed a nearby possible duplicate and chose a separate report.',
      });
    }
  }

  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: 'created',
    toStatus: 'submitted',
    actor: user,
    publicNote: `Report received with reference ${referenceCode}.`,
    source: 'citizen',
  });

  await notifyUsers([user.id], {
    type: 'report_received',
    title: `Report received: ${referenceCode}`,
    body: `Your report "${title}" was received. You can follow its progress in My Reports.`,
    cityId: user.cityId,
    issueId: String(issue._id),
    data: { issueId: String(issue._id), referenceCode },
  });

  if (env.AI_ENABLED) {
    await enqueueJob('issue.classify', { issueId: String(issue._id) });
  }

  const detail = await getIssueDetail(String(issue._id), user, { staffAccess: false, includeInternal: false });
  return detail;
}

export function canStaffAccessIssue(user: AuthUser, issue: Record<string, any>): boolean {
  if (user.roles.includes('platform_admin')) return true;
  if (String(issue['cityId']) !== user.cityId) return false;
  if (user.roles.includes('city_admin') || user.roles.includes('supervisor')) return true;
  if (user.roles.includes('field_worker')) {
    return Boolean(issue['assignedTo'] && String(issue['assignedTo']) === user.id);
  }
  if (user.roles.includes('department_operator')) {
    if (!issue['assignedDepartmentId']) return true;
    return user.departmentIds.includes(String(issue['assignedDepartmentId']));
  }
  return false;
}

export interface DetailOptions {
  staffAccess?: boolean;
  includeInternal?: boolean;
}

export async function getIssueDetail(
  issueId: string,
  viewer?: AuthUser,
  options: DetailOptions = {},
): Promise<IssueDetail> {
  if (!mongoose.isValidObjectId(issueId)) throw new NotFoundError('Issue');
  const issue = await Issue.findById(issueId).populate(DETAIL_POPULATE_PATHS as never).lean();
  if (!issue) throw new NotFoundError('Issue');
  if (issue.status === 'merged') throw new NotFoundError('Issue');
  if (issue.moderationStatus === 'hidden' && !options.staffAccess) throw new NotFoundError('Issue');
  if (options.staffAccess) {
    if (!viewer) throw new ForbiddenError();
    if (!canStaffAccessIssue(viewer, issue)) throw new ForbiddenError();
  }

  const [events, observations, assignment, follow] = await Promise.all([
    IssueEvent.find({ issueId: issue._id })
      .sort({ createdAt: 1 })
      .populate({ path: 'evidenceIds', match: { deletedAt: null }, select: '+derivativeKeys.public +derivativeKeys.thumbnail' })
      .lean(),
    Observation.find({
      issueId: issue._id,
      ...(options.staffAccess ? {} : { moderationStatus: 'visible' }),
    })
      .sort({ createdAt: -1 })
      .populate([
        { path: 'userId', select: 'displayName anonymizedAt' },
        { path: 'mediaIds', match: { deletedAt: null }, select: '+derivativeKeys.public +derivativeKeys.thumbnail' },
      ] as never)
      .lean(),
    Assignment.findOne({ issueId: issue._id, status: { $in: ['pending', 'accepted', 'in_progress'] } })
      .sort({ createdAt: -1 })
      .populate([
        { path: 'teamId', select: 'name' },
        { path: 'assigneeId', select: 'displayName' },
      ] as never)
      .lean(),
    viewer ? Follow.findOne({ userId: viewer.id, issueId: issue._id }).select('_id').lean() : null,
  ]);

  const followed = new Set<string>(follow ? [String(issue._id)] : []);
  const summary = toIssueSummary(issue, {
    viewer,
    followedIssueIds: followed,
    staffAccess: options.staffAccess,
  });

  const publicEventTypes = new Set([
    'created',
    'edited',
    'status_changed',
    'acknowledged',
    'assigned',
    'work_started',
    'evidence_added',
    'observation_added',
    'resolution_submitted',
    'resolution_confirmed',
    'resolution_challenged',
    'reopened',
    'merged',
    'moderated',
    'appeal_submitted',
    'verification_window_closed',
    'sla_breached',
  ]);
  const timeline = events
    .filter((event) => event.publicNote || event.toStatus || (publicEventTypes.has(event.eventType) && event.eventType !== 'note_added'))
    .map((event) => toTimelineEvent(event, { staffAccess: options.staffAccess }));
  const internalNotes = options.includeInternal
    ? events.filter((event) => event.internalNote).map((event) => toTimelineEvent(event, { includeInternal: true, staffAccess: true }))
    : undefined;

  const record = issue as unknown as Record<string, any>;
  if (record['moderationStatus'] === 'restricted' && !options.staffAccess) {
    summary.title = 'Report under moderation review';
    summary.description = 'This report is under moderation review. Public details are temporarily limited.';
    summary.media = [];
  }

  const isOwner = Boolean(viewer && String(record['reporterId']?._id ?? record['reporterId']) === viewer.id);
  const status = record['status'] as IssueStatus;
  const editable = ['submitted', 'under_review', 'awaiting_information'].includes(status);
  const canOperate = Boolean(
    viewer &&
      (viewer.permissions.includes('issue:read:department') || viewer.permissions.includes('issue:read:city')) &&
      viewer.cityId === String(record['cityId']),
  );

  const detail: IssueDetail = {
    ...summary,
    timeline,
    observations: observations.map((observation) => toObservationDto(observation, viewer, options.staffAccess)),
    reporter: reporterDto(issue, viewer),
    assignment: assignment
      ? {
          id: String(assignment._id),
          teamName: (assignment.teamId as unknown as Record<string, any> | null)?.name ?? null,
          assigneeName: (assignment.assigneeId as unknown as Record<string, any> | null)?.displayName ?? null,
          status: assignment.status,
          acceptedAt: assignment.acceptedAt ? new Date(assignment.acceptedAt).toISOString() : null,
          startedAt: assignment.startedAt ? new Date(assignment.startedAt).toISOString() : null,
          completedAt: assignment.completedAt ? new Date(assignment.completedAt).toISOString() : null,
        }
      : null,
    resolutionEvidence: toMediaDtoList(record['completionMediaIds'] ?? [], { staffAccess: options.staffAccess }),
    verification: {
      required: status === 'resolved_pending_verification',
      citizenConfirmed: Number(record['verification']?.citizenConfirmed ?? 0),
      citizenChallenged: Number(record['verification']?.citizenChallenged ?? 0),
      windowEndsAt: record['verification']?.windowEndsAt
        ? new Date(record['verification'].windowEndsAt).toISOString()
        : undefined,
    },
    canEdit: isOwner && editable,
    canChallenge: Boolean(viewer && status === 'resolved_pending_verification'),
    canVerify: Boolean(viewer && status === 'resolved_pending_verification'),
    canOperate,
    ...(options.staffAccess ? { descriptionRaw: String(record['description'] ?? '') } : {}),
    ...(options.includeInternal && internalNotes ? { internalNotes } : {}),
  };

  return detail;
}

export async function updateIssueReport(
  issueId: string,
  input: UpdateIssueInput,
  user: AuthUser,
): Promise<IssueDetail> {
  const issue = await Issue.findById(issueId);
  if (!issue) throw new NotFoundError('Issue');
  if (String(issue.reporterId) !== user.id) throw new ForbiddenError('You can only edit your own report.');
  if (!['submitted', 'under_review', 'awaiting_information'].includes(issue.status)) {
    throw new ValidationError('This report can no longer be edited because work has started. Add an observation instead.');
  }
  if (Number(issue.version ?? 0) !== input.version) {
    throw new ConflictError('This report changed while you were editing. Reload and try again.', 'VERSION_CONFLICT');
  }
  const before = { title: issue.title, description: issue.description, categoryId: String(issue.categoryId) };

  if (input.categoryId && input.categoryId !== String(issue.categoryId)) {
    if (issue.status !== 'submitted' && issue.status !== 'under_review') {
      throw new ValidationError('The category can only be changed before acknowledgement.');
    }
    const category = await Category.findOne({
      _id: input.categoryId,
      isActive: true,
      $or: [{ cityId: user.cityId }, { cityId: null }],
    });
    if (!category) throw new ValidationError('The selected category is not available.');
    issue.categoryId = category._id;
    const sla = await resolveSlaSnapshot(user.cityId, String(category._id), issue.priority);
    issue.sla = sla as never;
  }

  if (input.title !== undefined) issue.title = cleanText(input.title, 160);
  if (input.description !== undefined) {
    const description = cleanMultiline(input.description, 5000);
    const findings = scanPersonalInfo(description);
    issue.description = description;
    issue.descriptionPublic =
      env.PERSONAL_INFO_REDACTION && findings.length > 0 ? redactPersonalInfo(description) : description;
    issue.containsPersonalInfo = findings.length > 0;
    issue.personalInfoTypes = [...new Set(findings.map((finding) => finding.type))];
  }
  if (input.landmark !== undefined) issue.landmark = input.landmark;
  if (input.crossStreet !== undefined) issue.crossStreet = input.crossStreet;
  if (input.accessibilityImpact !== undefined) issue.accessibilityImpact = input.accessibilityImpact;
  if (input.isRecurring !== undefined) issue.isRecurring = input.isRecurring;
  issue.version = Number(issue.version ?? 0) + 1;
  issue.lastActivityAt = new Date();
  await issue.save();

  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: 'edited',
    actor: user,
    publicNote: 'The reporter updated this report.',
    source: 'citizen',
    metadata: { before, after: { title: issue.title, categoryId: String(issue.categoryId) } },
  });
  return getIssueDetail(issueId, user, { staffAccess: false, includeInternal: false });
}

export async function followIssue(issueId: string, user: AuthUser): Promise<{ following: boolean; followCount: number }> {
  const issue = await Issue.findOne({ _id: issueId, ...issueVisibilityFilter() }).select('_id followCount cityId');
  if (!issue) throw new NotFoundError('Issue');
  const result = await Follow.updateOne(
    { userId: user.id, issueId: issue._id },
    { $setOnInsert: { userId: user.id, issueId: issue._id, cityId: issue.cityId, createdAt: new Date() } },
    { upsert: true },
  );
  if (result.upsertedCount > 0) {
    await Issue.updateOne({ _id: issue._id }, { $inc: { followCount: 1 } });
  }
  const updated = await Issue.findById(issue._id).select('followCount').lean();
  return { following: true, followCount: updated?.followCount ?? 0 };
}

export async function unfollowIssue(issueId: string, user: AuthUser): Promise<{ following: boolean; followCount: number }> {
  const result = await Follow.deleteOne({ userId: user.id, issueId });
  if (result.deletedCount > 0) {
    await Issue.updateOne({ _id: issueId }, { $inc: { followCount: -1 } });
  }
  const issue = await Issue.findById(issueId).select('followCount').lean();
  return { following: false, followCount: Math.max(0, issue?.followCount ?? 0) };
}

export async function addObservationToIssue(
  issueId: string,
  input: ObservationInput,
  user: AuthUser,
): Promise<IssueDetail> {
  const issue = await Issue.findOne({ _id: issueId, ...issueVisibilityFilter() });
  if (!issue) throw new NotFoundError('Issue');
  if (String(issue.cityId) !== user.cityId) throw new ForbiddenError();

  const type = input.type as ObservationType;
  const resolutionType = type === 'resolution_confirm' || type === 'resolution_challenge';
  if (resolutionType && issue.status !== 'resolved_pending_verification') {
    throw new ValidationError('Resolution verification is only available while a resolution is awaiting verification.');
  }
  if ((type === 'confirm' || type === 'still_present') && !isOpenStatus(issue.status)) {
    throw new ValidationError('This issue is not currently open for confirmations.');
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const duplicate = await Observation.findOne({
    issueId: issue._id,
    userId: user.id,
    type,
    createdAt: { $gte: since },
  })
    .select('_id')
    .lean();
  if (duplicate) throw new ConflictError('You already added this response in the last 24 hours.', 'DUPLICATE_OBSERVATION');

  const description = input.description ? cleanMultiline(input.description, 2000) : null;
  await validateMediaOwnership(input.mediaIds, user.id, user.cityId, String(issue._id));
  const observation = await Observation.create({
    issueId: issue._id,
    cityId: issue.cityId,
    userId: user.id,
    type,
    description,
    mediaIds: [],
    isVerifiedContributor: user.roles.includes('community_contributor') || user.roles.includes('field_worker'),
  });

  try {
    await attachMediaToIssue({
      mediaIds: input.mediaIds,
      userId: user.id,
      cityId: user.cityId,
      issueId: String(issue._id),
      stage: 'observation',
    });
    if (input.mediaIds.length > 0) {
      await Observation.updateOne({ _id: observation._id }, { $set: { mediaIds: input.mediaIds } });
    }
  } catch (error) {
    await Observation.deleteOne({ _id: observation._id });
    throw error;
  }

  const inc: Record<string, number> = { observationCount: 1 };
  const set: Record<string, unknown> = { lastActivityAt: new Date() };
  if (type === 'confirm' || type === 'still_present') inc['confirmationCount'] = 1;
  if (resolutionType) inc['verification.citizenConfirmed'] = 0;
  if (type === 'resolution_confirm') {
    inc['verification.citizenConfirmed'] = 1;
    if (String(issue.reporterId) === user.id) {
      set['status'] = 'resolved_verified';
      set['verifiedAt'] = new Date();
      set['verification.outcome'] = 'citizen_verified';
      set['verification.reporterConfirmed'] = true;
      inc['version'] = 1;
    }
  }
  if (type === 'resolution_challenge') {
    inc['verification.citizenChallenged'] = 1;
    inc['reopenCount'] = 1;
    set['status'] = 'reopened';
    set['reopenedAt'] = new Date();
    set['verification.outcome'] = 'challenged';
    inc['version'] = 1;
  }
  await Issue.updateOne({ _id: issue._id }, { $inc: inc, $set: set });

  if (type === 'resolution_challenge') {
    await addIssueEvent({
      issueId: String(issue._id),
      cityId: String(issue.cityId),
      eventType: 'resolution_challenged',
      fromStatus: 'resolved_pending_verification',
      toStatus: 'reopened',
      actor: user,
      publicNote: 'A resident challenged the resolution. The case has been reopened for review.',
      source: 'citizen',
      evidenceIds: input.mediaIds,
    });
    await notifyStaffRoles({
      cityId: String(issue.cityId),
      roles: ['department_operator', 'supervisor', 'city_admin'],
      departmentId: issue.assignedDepartmentId ? String(issue.assignedDepartmentId) : null,
      payload: {
        type: 'issue_reopened',
        title: `Resolution challenged: ${issue.referenceCode}`,
        body: `A resident challenged the resolution for "${issue.title}". Review the case and reopen workflow.`,
        cityId: String(issue.cityId),
        issueId: String(issue._id),
        data: { issueId: String(issue._id), referenceCode: issue.referenceCode },
      },
    });
  } else if (type === 'resolution_confirm') {
    await addIssueEvent({
      issueId: String(issue._id),
      cityId: String(issue.cityId),
      eventType: 'resolution_confirmed',
      fromStatus: 'resolved_pending_verification',
      toStatus: String(issue.reporterId) === user.id ? 'resolved_verified' : undefined,
      actor: user,
      publicNote:
        String(issue.reporterId) === user.id
          ? 'The reporter confirmed the resolution.'
          : 'A resident confirmed the resolution. Supporting community signals do not replace official verification.',
      source: 'citizen',
      evidenceIds: input.mediaIds,
    });
  } else {
    await addIssueEvent({
      issueId: String(issue._id),
      cityId: String(issue.cityId),
      eventType: 'observation_added',
      actor: user,
      publicNote:
        type === 'confirm'
          ? 'A resident confirmed they see this issue too.'
          : type === 'still_present'
            ? 'A resident confirmed the issue is still present.'
            : 'A resident added additional context.',
      source: 'citizen',
      evidenceIds: input.mediaIds,
    });
  }

  const followers = await Follow.find({ issueId: issue._id }).select('userId').lean();
  const recipientIds = new Set<string>([String(issue.reporterId), ...followers.map((follow) => String(follow.userId))]);
  recipientIds.delete(user.id);
  await notifyUsers([...recipientIds], {
    type: type === 'resolution_challenge' ? 'issue_reopened' : 'neighbourhood_update',
    title: `${issue.referenceCode} has a new community update`,
    body:
      type === 'resolution_challenge'
        ? `A resident challenged the resolution for "${issue.title}".`
        : type === 'resolution_confirm'
          ? `A resident confirmed the resolution for "${issue.title}".`
          : `A resident added an observation to "${issue.title}".`,
    cityId: String(issue.cityId),
    issueId: String(issue._id),
    data: { issueId: String(issue._id), referenceCode: issue.referenceCode },
  });

  await User.updateOne({ _id: user.id }, { $inc: { contributionPoints: 2 } }).catch(() => undefined);
  return getIssueDetail(issueId, user, { staffAccess: false, includeInternal: false });
}

export async function challengeResolution(
  issueId: string,
  input: { reason: string; mediaIds: string[] },
  user: AuthUser,
): Promise<IssueDetail> {
  return addObservationToIssue(
    issueId,
    {
      type: 'resolution_challenge',
      description: input.reason,
      mediaIds: input.mediaIds,
    },
    user,
  );
}

export async function reportIssueContent(
  issueId: string,
  input: { targetType: 'issue' | 'observation' | 'media' | 'comment'; targetId?: string; reason: string; details?: string },
  user: AuthUser,
): Promise<{ caseId: string; message: string }> {
  const issue = await Issue.findOne({ _id: issueId, ...issueVisibilityFilter() }).select('_id cityId moderationFlags');
  if (!issue) throw new NotFoundError('Issue');
  if (String(issue.cityId) !== user.cityId) throw new ForbiddenError();

  let targetId = input.targetId ?? issueId;
  if (input.targetType === 'observation') {
    if (!input.targetId) throw new ValidationError('Choose the observation you are reporting.');
    const observation = await Observation.findOne({ _id: input.targetId, issueId: issue._id }).select('_id').lean();
    if (!observation) throw new NotFoundError('Observation');
    targetId = String(observation._id);
  }
  if (input.targetType === 'media') {
    if (!input.targetId) throw new ValidationError('Choose the media you are reporting.');
    const media = await Media.findOne({ _id: input.targetId, issueId: issue._id }).select('_id').lean();
    if (!media) throw new NotFoundError('Media');
    targetId = String(media._id);
  }

  const moderationCase = await ModerationCase.create({
    cityId: issue.cityId,
    issueId: issue._id,
    targetType: input.targetType,
    targetId,
    reportedBy: user.id,
    reason: input.reason,
    details: input.details ? cleanMultiline(input.details, 2000) : null,
    status: 'open',
  });

  if (input.reason === 'personal_information') {
    await Issue.updateOne({ _id: issue._id }, { $addToSet: { moderationFlags: 'personal_information_reported' } });
  }

  await notifyStaffRoles({
    cityId: String(issue.cityId),
    roles: ['supervisor', 'city_admin'],
    payload: {
      type: 'moderation',
      title: 'New moderation report',
      body: `A resident reported content for review (${input.reason}).`,
      cityId: String(issue.cityId),
      issueId: String(issue._id),
      data: { moderationCaseId: String(moderationCase._id), issueId: String(issue._id) },
    },
  });

  return { caseId: String(moderationCase._id), message: 'Thank you. A moderator will review this content.' };
}

export async function submitAppeal(issueId: string, reason: string, user: AuthUser): Promise<{ message: string }> {
  const issue = await Issue.findById(issueId);
  if (!issue) throw new NotFoundError('Issue');
  if (String(issue.reporterId) !== user.id) throw new ForbiddenError('Only the reporter can appeal this decision.');
  if (!['rejected', 'closed_unverified'].includes(issue.status)) {
    throw new ValidationError('This report is not in a state that can be appealed.');
  }
  const moderationCase = await ModerationCase.create({
    cityId: issue.cityId,
    issueId: issue._id,
    targetType: 'issue',
    targetId: String(issue._id),
    reportedBy: user.id,
    reason: 'other',
    details: `Appeal: ${cleanMultiline(reason, 2000)}`,
    status: 'open',
  });
  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: 'appeal_submitted',
    actor: user,
    publicNote: 'An appeal was submitted and is under review.',
    internalNote: `Appeal reason: ${cleanMultiline(reason, 2000)}`,
    source: 'citizen',
  });
  await notifyStaffRoles({
    cityId: String(issue.cityId),
    roles: ['supervisor', 'city_admin'],
    payload: {
      type: 'moderation',
      title: `Appeal received: ${issue.referenceCode}`,
      body: `The reporter appealed the decision on "${issue.title}".`,
      cityId: String(issue.cityId),
      issueId: String(issue._id),
      data: { moderationCaseId: String(moderationCase._id), issueId: String(issue._id) },
    },
  });
  return { message: 'Your appeal has been submitted for review.' };
}

export async function getMyIssues(
  user: AuthUser,
  query: { page: number; pageSize: number; status?: string },
): Promise<Paginated<IssueSummary>> {
  const filter: Record<string, unknown> = { reporterId: user.id };
  const statuses = parseStatusFilter(query.status);
  if (statuses && statuses.length > 0) filter['status'] = { $in: statuses };
  const [docs, total] = await Promise.all([
    Issue.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .populate(POPULATE_PATHS as never)
      .lean(),
    Issue.countDocuments(filter),
  ]);
  return {
    items: docs.map((doc) => toIssueSummary(doc, { viewer: user })),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function getMyFollowing(
  user: AuthUser,
  query: { page: number; pageSize: number },
): Promise<Paginated<IssueSummary>> {
  const follows = await Follow.find({ userId: user.id })
    .sort({ createdAt: -1 })
    .skip((query.page - 1) * query.pageSize)
    .limit(query.pageSize)
    .lean();
  const total = await Follow.countDocuments({ userId: user.id });
  const ids = follows.map((follow) => follow.issueId);
  const docs = await Issue.find({ _id: { $in: ids }, ...issueVisibilityFilter() })
    .populate(POPULATE_PATHS as never)
    .lean();
  const byId = new Map(docs.map((doc) => [String(doc._id), doc]));
  const items = ids
    .map((id) => byId.get(String(id)))
    .filter(Boolean)
    .map((doc) => toIssueSummary(doc, { viewer: user, followedIssueIds: new Set(ids.map(String)) }));
  return { items, total, page: query.page, pageSize: query.pageSize };
}

export async function getIssueForModeration(issueId: string, user: AuthUser): Promise<IssueDetail> {
  return getIssueDetail(issueId, user, { staffAccess: true, includeInternal: true });
}

export async function getIssueRawForOperations(issueId: string, user: AuthUser) {
  const issue = await Issue.findById(issueId);
  if (!issue) throw new NotFoundError('Issue');
  if (!canStaffAccessIssue(user, issue.toObject())) throw new ForbiddenError();
  return issue;
}

export async function listDepartmentOptions(cityId: string) {
  return Department.find({ cityId, isActive: true }).select('name code categoryIds').sort({ name: 1 }).lean();
}

export async function notifyIssueStakeholders(
  issue: { _id: unknown; cityId: unknown; reporterId: unknown; title: string; referenceCode: string },
  payload: { type: Parameters<typeof notifyUsers>[1]['type']; title: string; body: string; excludeUserId?: string },
): Promise<void> {
  const followers = await Follow.find({ issueId: issue._id }).select('userId').lean();
  const ids = new Set<string>([String(issue.reporterId), ...followers.map((follow) => String(follow.userId))]);
  if (payload.excludeUserId) ids.delete(payload.excludeUserId);
  await notifyUsers([...ids], {
    type: payload.type,
    title: payload.title,
    body: payload.body,
    cityId: String(issue.cityId),
    issueId: String(issue._id),
    data: { issueId: String(issue._id), referenceCode: issue.referenceCode },
  });
}

export async function resolvePublicCitySummary(citySlug: string): Promise<Record<string, unknown>> {
  const city = await City.findOne({ slug: citySlug, isActive: true }).lean();
  if (!city) throw new NotFoundError('City');
  const threshold = Math.max(5, city.settings?.publicSuppressionThreshold ?? env.PUBLIC_SUPPRESSION_THRESHOLD);
  const cityId = city._id;
  const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
  const base = { cityId, moderationStatus: 'visible', status: { $ne: 'merged' }, createdAt: { $gte: since } };
  const [totals, byCategory, byWard, recent, resolvedDurations, verifiedCount] = await Promise.all([
    Issue.aggregate([
      { $match: base },
      {
        $group: {
          _id: null,
          issues: { $sum: 1 },
          open: { $sum: { $cond: [{ $in: ['$status', OPEN_STATUSES] }, 1, 0] } },
          resolved: { $sum: { $cond: [{ $in: ['$status', ['resolved_verified', 'closed']] }, 1, 0] } },
          overdue: { $sum: { $cond: [{ $and: [{ $ne: ['$sla.resolutionBreachedAt', null] }, { $not: [{ $in: ['$status', ['resolved_verified', 'closed']] }] }] }, 1, 0] } },
        },
      },
    ]),
    Issue.aggregate([
      { $match: base },
      { $group: { _id: '$categoryId', count: { $sum: 1 }, open: { $sum: { $cond: [{ $in: ['$status', OPEN_STATUSES] }, 1, 0] } }, resolved: { $sum: { $cond: [{ $in: ['$status', ['resolved_verified', 'closed']] }, 1, 0] } } } },
      { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'category' } },
      { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
      { $sort: { count: -1 } },
    ]),
    Issue.aggregate([
      { $match: base },
      { $group: { _id: '$wardId', count: { $sum: 1 }, open: { $sum: { $cond: [{ $in: ['$status', OPEN_STATUSES] }, 1, 0] } }, resolved: { $sum: { $cond: [{ $in: ['$status', ['resolved_verified', 'closed']] }, 1, 0] } } } },
      { $lookup: { from: 'wards', localField: '_id', foreignField: '_id', as: 'ward' } },
      { $unwind: { path: '$ward', preserveNullAndEmptyArrays: true } },
      { $sort: { count: -1 } },
    ]),
    Issue.find({ ...issueVisibilityFilter(), cityId })
      .sort({ createdAt: -1 })
      .limit(6)
      .populate([
        { path: 'categoryId', select: 'name nameGu slug icon color' },
        { path: 'wardId', select: 'name code' },
        { path: 'mediaIds', match: { deletedAt: null }, select: '+derivativeKeys.public +derivativeKeys.thumbnail', perDocumentLimit: 1 },
      ] as never)
      .lean(),
    Issue.aggregate([
      { $match: { ...base, resolvedAt: { $ne: null } } },
      { $project: { hours: { $divide: [{ $subtract: ['$resolvedAt', '$submittedAt'] }, 3_600_000] } } },
      { $sort: { hours: 1 } },
      { $limit: 1000 },
    ]),
    Issue.countDocuments({ ...base, status: 'resolved_verified' }),
  ]);

  const total = totals[0] ?? { issues: 0, open: 0, resolved: 0, overdue: 0 };
  const medianResolutionHours = resolvedDurations.length
    ? resolvedDurations[Math.floor(resolvedDurations.length / 2)]?.hours ?? null
    : null;
  const resolvedTotal = Number(total.resolved ?? 0);

  return {
    city: { name: city.name, slug: city.slug, state: city.state, country: city.country },
    generatedAt: new Date().toISOString(),
    coverageNote:
      'Synthetic/demo data unless a participating authority has approved live reporting. Counts are aggregate and privacy-suppressed below the configured threshold. These figures are not official municipal statistics.',
    totals: {
      issues: Number(total.issues ?? 0),
      open: Number(total.open ?? 0),
      resolved: resolvedTotal,
      overdue: Number(total.overdue ?? 0),
    },
    rates: {
      verifiedResolutionRate: resolvedTotal > 0 ? verifiedCount / resolvedTotal : null,
      medianResolutionHours,
    },
    byCategory: byCategory.map((row) => ({
      key: String(row._id ?? 'uncategorised'),
      label: row.category?.name ?? 'Uncategorised',
      count: row.count,
      open: row.open,
      resolved: row.resolved,
      suppressed: row.count < threshold,
    })),
    byWard: byWard.map((row) => ({
      key: String(row._id ?? 'unassigned'),
      label: row.ward?.name ?? 'Unassigned',
      count: row.count,
      open: row.open,
      resolved: row.resolved,
      suppressed: row.count < threshold,
    })),
    recentIssues: recent.map((doc) => toIssueSummary(doc)),
    methodology: {
      period: 'Rolling 365 days',
      suppression: `Groups with fewer than ${threshold} reports are marked suppressed to reduce re-identification risk.`,
      resolution: 'Resolved counts include evidence-backed resolutions marked resolved_verified or closed. Pending verification is excluded.',
      overdue: 'Cases past their configured CivicPulse demonstration target and not yet resolved.',
      dataLimitations:
        'Reports depend on voluntary participation. A rise in reports can mean better participation, worsening infrastructure, or both. Hotspots do not prove negligence or causation.',
    },
  };
}
