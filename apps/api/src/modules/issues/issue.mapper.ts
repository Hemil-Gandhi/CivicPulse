import type {
  IssueDetail,
  IssueStatus,
  IssueSummary,
  Observation,
  TimelineEvent,
} from '@civicpulse/contracts';
import type { AuthUser } from '../../types/express';
import { asArray, asRecord, booleanValue, idOf, isoDate, numberValue } from '../../common/utils/lean';
import { publicDisplayName } from '../../common/utils/sanitize';
import { getSlaState } from '../../domain/sla';
import { toMediaDto, toMediaDtoList } from '../media/media.mapper';

export interface IssueMapperContext {
  viewer?: AuthUser;
  followedIssueIds?: Set<string>;
  distanceMeters?: number;
  staffAccess?: boolean;
  includeInternal?: boolean;
}

function categoryDto(value: unknown): IssueSummary['category'] {
  const record = asRecord(value);
  return {
    id: idOf(record) ?? '',
    name: String(record['name'] ?? 'Uncategorised'),
    slug: String(record['slug'] ?? 'other'),
    icon: String(record['icon'] ?? 'pin'),
    color: String(record['color'] ?? '#0F766E'),
    ...(record['nameGu'] ? { nameGu: String(record['nameGu']) } : {}),
  } as IssueSummary['category'];
}

function wardDto(value: unknown): IssueSummary['ward'] {
  if (!value) return null;
  const record = asRecord(value);
  return {
    id: idOf(record) ?? '',
    name: String(record['name'] ?? ''),
    code: String(record['code'] ?? ''),
  };
}

function departmentDto(value: unknown): IssueSummary['assignedDepartment'] {
  if (!value) return null;
  const record = asRecord(value);
  return { id: idOf(record) ?? '', name: String(record['name'] ?? '') };
}

function slaDto(record: Record<string, any>, status: IssueStatus): IssueSummary['sla'] {
  const sla = asRecord(record['sla']);
  const resolvedAt = isoDate(record['resolvedAt']);
  const dueAtRaw = sla['resolutionDueAt'];
  const dueAt = dueAtRaw ? new Date(String(dueAtRaw)) : null;
  const completedAt = resolvedAt ? new Date(resolvedAt) : null;
  const state = getSlaState({ dueAt, completedAt });
  return {
    state: status === 'resolved_verified' && state === 'met' ? 'met' : state,
    acknowledgementDueAt: isoDate(sla['acknowledgementDueAt']),
    resolutionDueAt: isoDate(sla['resolutionDueAt']),
    resolutionBreachedAt: isoDate(sla['resolutionBreachedAt']),
  };
}

export function toIssueSummary(issue: unknown, context: IssueMapperContext = {}): IssueSummary {
  const record = asRecord(issue);
  const id = idOf(record) ?? '';
  const status = (record['status'] as IssueStatus) ?? 'submitted';
  const viewer = context.viewer;
  const isOwner = Boolean(viewer && String(record['reporterId']) === viewer.id);
  const location = context.staffAccess ? asRecord(record['location']) : asRecord(record['publicLocation']);
  const coordinates = asArray<number>(location['coordinates']);
  const media = asArray(record['mediaIds']);
  const assignedDepartment = record['assignedDepartmentId'];

  return {
    id,
    referenceCode: String(record['referenceCode'] ?? ''),
    title: String(record['title'] ?? ''),
    description: String(record['descriptionPublic'] ?? record['description'] ?? ''),
    status,
    priority: (record['priority'] as IssueSummary['priority']) ?? 'normal',
    category: categoryDto(record['categoryId']),
    ward: wardDto(record['wardId']),
    location: {
      type: 'Point',
      coordinates: [Number(coordinates[0] ?? 0), Number(coordinates[1] ?? 0)] as [number, number],
    },
    locationSource: (record['locationSource'] as IssueSummary['locationSource']) ?? 'map_pin',
    landmark: typeof record['landmark'] === 'string' ? record['landmark'] : null,
    media: toMediaDtoList(media, { staffAccess: context.staffAccess }),
    confirmationCount: numberValue(record['confirmationCount']),
    observationCount: numberValue(record['observationCount']),
    followCount: numberValue(record['followCount']),
    isFollowing: context.followedIssueIds?.has(id) ?? false,
    isOwner,
    assignedDepartment: departmentDto(assignedDepartment),
    sla: slaDto(record, status),
    submittedAt: isoDate(record['submittedAt']) ?? isoDate(record['createdAt']) ?? new Date(0).toISOString(),
    acknowledgedAt: isoDate(record['acknowledgedAt']),
    resolvedAt: isoDate(record['resolvedAt']),
    verifiedAt: isoDate(record['verifiedAt']),
    createdAt: isoDate(record['createdAt']) ?? new Date(0).toISOString(),
    updatedAt: isoDate(record['updatedAt']) ?? new Date(0).toISOString(),
    ...(typeof context.distanceMeters === 'number' ? { distanceMeters: Math.round(context.distanceMeters) } : {}),
    isSynthetic: booleanValue(record['isSynthetic']),
    ...(context.staffAccess ? { moderationStatus: record['moderationStatus'] } : {}),
    aiSuggestion: context.staffAccess ? aiSuggestionDto(record['aiSuggestion']) : null,
  };
}

function aiSuggestionDto(value: unknown): IssueSummary['aiSuggestion'] {
  if (!value) return null;
  const record = asRecord(value);
  return {
    suggestedCategory: record['suggestedCategorySlug'] ? String(record['suggestedCategorySlug']) : null,
    confidence: typeof record['confidence'] === 'number' ? record['confidence'] : null,
    suggestedTitle: record['suggestedTitle'] ? String(record['suggestedTitle']) : null,
    needsHumanReview: Boolean(record['needsHumanReview']),
    modelVersion: record['modelVersion'] ? String(record['modelVersion']) : null,
  };
}

export function toTimelineEvent(event: unknown, context: IssueMapperContext = {}): TimelineEvent {
  const record = asRecord(event);
  return {
    id: idOf(record) ?? '',
    eventType: String(record['eventType'] ?? 'updated'),
    fromStatus: (record['fromStatus'] as IssueStatus | null) ?? null,
    toStatus: (record['toStatus'] as IssueStatus | null) ?? null,
    actorRole: record['actorRole'] ? String(record['actorRole']) : null,
    actorDisplayName: record['actorDisplayName'] ? String(record['actorDisplayName']) : null,
    publicNote: record['publicNote'] ? String(record['publicNote']) : null,
    internalNote: context.includeInternal && record['internalNote'] ? String(record['internalNote']) : null,
    reasonCode: record['reasonCode'] ? String(record['reasonCode']) : null,
    source: (record['source'] as TimelineEvent['source']) ?? 'system',
    evidence: toMediaDtoList(asArray(record['evidenceIds']), { staffAccess: context.staffAccess }),
    createdAt: isoDate(record['createdAt']) ?? new Date(0).toISOString(),
  };
}

export function toObservationDto(observation: unknown, viewer?: AuthUser, staffAccess = false): Observation {
  const record = asRecord(observation);
  const user = asRecord(record['userId']);
  const anonymized = Boolean(user['anonymizedAt']);
  const displayName = user['displayName'] ? publicDisplayName(String(user['displayName'])) : 'Community member';
  return {
    id: idOf(record) ?? '',
    type: (record['type'] as Observation['type']) ?? 'additional_context',
    description: record['description'] ? String(record['description']) : null,
    userDisplayName: anonymized ? 'Community member' : displayName,
    isVerifiedContributor: booleanValue(record['isVerifiedContributor']),
    media: toMediaDtoList(asArray(record['mediaIds']), { staffAccess }),
    createdAt: isoDate(record['createdAt']) ?? new Date(0).toISOString(),
    isMine: Boolean(viewer && String(record['userId']?._id ?? record['userId']) === viewer.id),
  };
}

export function reporterDto(issue: unknown, viewer?: AuthUser): IssueDetail['reporter'] {
  const record = asRecord(issue);
  const reporter = asRecord(record['reporterId']);
  if (record['reporterAnonymous']) return { displayName: 'Anonymous reporter', isVerified: false };
  if (!reporter['displayName']) return null;
  if (reporter['anonymizedAt']) return { displayName: 'Community member', isVerified: false };
  return {
    displayName: publicDisplayName(String(reporter['displayName'])),
    isVerified: Boolean(reporter['isVerified']),
  };
}
