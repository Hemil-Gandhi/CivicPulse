import mongoose from 'mongoose';
import type { IssueStatus, IssueSummary, Role } from '@civicpulse/contracts';
import type { AuthUser } from '../../types/express';
import { env } from '../../config/env';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../common/errors/AppError';
import { cleanMultiline } from '../../common/utils/sanitize';
import {
  ACTIVE_OPERATIONAL_STATUSES,
  OPEN_STATUSES,
  assertTransition,
  priorityRank,
} from '../../domain/issueWorkflow';
import {
  Assignment,
  Category,
  City,
  Department,
  DuplicateDecision,
  Follow,
  Issue,
  Media,
  Observation,
  Team,
  User,
} from '../../models';
import { addIssueEvent } from '../../services/issueEvent.service';
import { notifyStaffRoles, notifyUsers } from '../../services/notification.service';
import { recordUserAudit } from '../../services/audit.service';
import { attachMediaToIssue, validateMediaOwnership } from '../media/media.service';
import { getIssueDetail, notifyIssueStakeholders } from '../issues/issue.service';
import { toIssueSummary } from '../issues/issue.mapper';
import type {
  AssignIssueInput,
  OperationsQueueQuery,
  StatusUpdateInput,
} from './operations.schemas';

const QUEUE_POPULATE = [
  { path: 'categoryId', select: 'name nameGu slug icon color' },
  { path: 'wardId', select: 'name code' },
  { path: 'assignedDepartmentId', select: 'name' },
  { path: 'mediaIds', match: { deletedAt: null }, select: '+derivativeKeys.public +derivativeKeys.thumbnail', perDocumentLimit: 1 },
  { path: 'assignedTo', select: 'displayName roles' },
  { path: 'assignedTeamId', select: 'name' },
];

const STAFF_ROLES: Role[] = ['field_worker', 'department_operator', 'supervisor', 'city_admin'];

export interface OperationsQueueItem extends IssueSummary {
  assignee?: { id: string; displayName: string } | null;
  assignedTeam?: { id: string; name: string } | null;
  version?: number;
}

export interface OperationsQueueResult {
  items: OperationsQueueItem[];
  total: number;
  page: number;
  pageSize: number;
  counts: {
    open: number;
    overdue: number;
    unassigned: number;
    awaitingVerification: number;
    dueSoon: number;
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function primaryRole(user: AuthUser): Role {
  const order: Role[] = [
    'city_admin',
    'supervisor',
    'department_operator',
    'field_worker',
    'community_contributor',
    'citizen',
    'platform_admin',
  ];
  return order.find((role) => user.roles.includes(role)) ?? 'citizen';
}

function isCityWide(user: AuthUser): boolean {
  return user.roles.includes('city_admin') || user.roles.includes('supervisor') || user.roles.includes('platform_admin');
}

export function assertOperationalAccess(user: AuthUser, issue: Record<string, any>): void {
  if (!user.roles.some((role) => STAFF_ROLES.includes(role) || role === 'platform_admin')) {
    throw new ForbiddenError('Operations access is limited to authorised staff.');
  }
  if (String(issue['cityId']) !== user.cityId && !user.roles.includes('platform_admin')) {
    throw new ForbiddenError('This case belongs to a different city.');
  }
  if (user.roles.includes('city_admin') || user.roles.includes('supervisor') || user.roles.includes('platform_admin')) {
    return;
  }
  if (user.roles.includes('department_operator')) {
    if (!issue['assignedDepartmentId']) return;
    if (!user.departmentIds.includes(String(issue['assignedDepartmentId']))) {
      throw new ForbiddenError('This case belongs to another department.');
    }
    return;
  }
  if (user.roles.includes('field_worker')) {
    if (!issue['assignedTo'] || String(issue['assignedTo']) !== user.id) {
      throw new ForbiddenError('Field workers can only access cases assigned to them.');
    }
    return;
  }
  throw new ForbiddenError();
}

async function departmentCategoryIds(departmentIds: string[]): Promise<string[]> {
  if (departmentIds.length === 0) return [];
  const categories = await Category.find({
    departmentId: { $in: departmentIds.map((id) => new mongoose.Types.ObjectId(id)) },
  })
    .select('_id')
    .lean();
  return categories.map((category) => String(category._id));
}

async function queueScope(user: AuthUser): Promise<Record<string, any>> {
  if (user.roles.includes('city_admin') || user.roles.includes('supervisor') || user.roles.includes('platform_admin')) {
    return { cityId: user.cityId };
  }
  if (user.roles.includes('department_operator')) {
    const categoryIds = await departmentCategoryIds(user.departmentIds);
    const or: Record<string, unknown>[] = [];
    if (user.departmentIds.length > 0) {
      or.push({ assignedDepartmentId: { $in: user.departmentIds } });
    }
    if (categoryIds.length > 0) {
      or.push({ assignedDepartmentId: null, categoryId: { $in: categoryIds } });
    }
    return { cityId: user.cityId, ...(or.length > 0 ? { $or: or } : { assignedDepartmentId: { $in: [] } }) };
  }
  if (user.roles.includes('field_worker')) {
    return { cityId: user.cityId, assignedTo: user.id };
  }
  throw new ForbiddenError('Operations access is limited to authorised staff.');
}

function parseStatuses(value?: string): IssueStatus[] | undefined {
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
      for (const status of ['resolved_pending_verification', 'resolved_verified', 'closed', 'closed_unverified'] as IssueStatus[]) {
        statuses.add(status);
      }
    } else {
      statuses.add(part as IssueStatus);
    }
  }
  return [...statuses];
}

function buildQueueFilter(scope: Record<string, any>, query: OperationsQueueQuery): Record<string, any> {
  const filter: Record<string, any> = { ...scope, status: { $ne: 'merged' } };
  const statuses = parseStatuses(query.status);
  if (statuses && statuses.length > 0) filter['status'] = { $in: statuses };
  if (query.departmentId) {
    if (Array.isArray(scope['$or'])) {
      filter['assignedDepartmentId'] = query.departmentId;
    } else {
      filter['assignedDepartmentId'] = query.departmentId;
    }
  }
  if (query.wardId) filter['wardId'] = query.wardId;
  if (query.categoryId) filter['categoryId'] = query.categoryId;
  if (query.assigneeId) filter['assignedTo'] = query.assigneeId;
  if (query.priority) filter['priority'] = query.priority;
  if (query.unassigned) filter['assignedTo'] = null;
  if (query.awaitingVerification) filter['status'] = 'resolved_pending_verification';
  if (query.overdue) {
    filter['sla.resolutionBreachedAt'] = { $ne: null };
    filter['status'] = { $in: ACTIVE_OPERATIONAL_STATUSES };
  }
  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), 'i');
    filter['$and'] = [
      ...(Array.isArray(filter['$and']) ? filter['$and'] : []),
      { $or: [{ title: regex }, { referenceCode: regex }, { landmark: regex }, { descriptionPublic: regex }] },
    ];
  }
  if (query.dateFrom || query.dateTo) {
    filter['createdAt'] = {
      ...(query.dateFrom ? { $gte: query.dateFrom } : {}),
      ...(query.dateTo ? { $lte: query.dateTo } : {}),
    };
  }
  return filter;
}

function queueSort(sort: OperationsQueueQuery['sort']): Record<string, 1 | -1> {
  switch (sort) {
    case 'oldest':
      return { createdAt: 1 };
    case 'newest':
      return { createdAt: -1 };
    case 'priority':
      return { priority: -1, 'sla.resolutionDueAt': 1 };
    case 'updated':
      return { lastActivityAt: -1 };
    case 'sla':
    default:
      return { 'sla.resolutionDueAt': 1, createdAt: 1 };
  }
}

export async function listOperationsQueue(user: AuthUser, query: OperationsQueueQuery): Promise<OperationsQueueResult> {
  const scope = await queueScope(user);
  const filter = buildQueueFilter(scope, query);
  const [docs, total, openCount, overdueCount, unassignedCount, awaitingCount, dueSoonCount] = await Promise.all([
    Issue.find(filter)
      .sort(queueSort(query.sort))
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .populate(QUEUE_POPULATE as never)
      .lean(),
    Issue.countDocuments(filter),
    Issue.countDocuments({ ...scope, status: { $in: ACTIVE_OPERATIONAL_STATUSES } }),
    Issue.countDocuments({ ...scope, 'sla.resolutionBreachedAt': { $ne: null }, status: { $in: ACTIVE_OPERATIONAL_STATUSES } }),
    Issue.countDocuments({ ...scope, assignedTo: null, status: { $in: ACTIVE_OPERATIONAL_STATUSES } }),
    Issue.countDocuments({ ...scope, status: 'resolved_pending_verification' }),
    Issue.countDocuments({
      ...scope,
      status: { $in: ACTIVE_OPERATIONAL_STATUSES },
      'sla.resolutionDueAt': { $gt: new Date(), $lt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    }),
  ]);

  const items = docs.map((doc) => {
    const record = doc as unknown as Record<string, any>;
    const assignee = record['assignedTo'];
    const team = record['assignedTeamId'];
    const summary = toIssueSummary(doc, { staffAccess: true });
    return {
      ...summary,
      version: Number(record['version'] ?? 0),
      assignee:
        assignee && typeof assignee === 'object'
          ? { id: String(assignee._id ?? ''), displayName: String(assignee.displayName ?? '') }
          : null,
      assignedTeam:
        team && typeof team === 'object' ? { id: String(team._id ?? ''), name: String(team.name ?? '') } : null,
    } satisfies OperationsQueueItem;
  });

  return {
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
    counts: {
      open: openCount,
      overdue: overdueCount,
      unassigned: unassignedCount,
      awaitingVerification: awaitingCount,
      dueSoon: dueSoonCount,
    },
  };
}

async function loadIssueForOps(issueId: string, user: AuthUser) {
  if (!mongoose.isValidObjectId(issueId)) throw new NotFoundError('Issue');
  const issue = await Issue.findById(issueId);
  if (!issue) throw new NotFoundError('Issue');
  if (issue.status === 'merged') throw new NotFoundError('Issue');
  assertOperationalAccess(user, issue.toObject());
  return issue;
}

async function cityVerificationWindowDays(cityId: unknown): Promise<number> {
  const city = await City.findById(cityId).select('settings').lean();
  return city?.settings?.verificationWindowDays ?? env.VERIFICATION_WINDOW_DAYS;
}

function resumePausedSla(issue: Record<string, any>, now: Date): void {
  const sla = issue['sla'] as Record<string, any> | undefined;
  if (!sla?.['pausedAt']) return;
  const pausedAt = new Date(String(sla['pausedAt']));
  const pausedMs = Math.max(0, now.getTime() - pausedAt.getTime());
  if (sla['acknowledgementDueAt']) {
    sla['acknowledgementDueAt'] = new Date(new Date(String(sla['acknowledgementDueAt'])).getTime() + pausedMs);
  }
  if (sla['resolutionDueAt']) {
    sla['resolutionDueAt'] = new Date(new Date(String(sla['resolutionDueAt'])).getTime() + pausedMs);
  }
  sla['pausedAt'] = null;
  sla['pauseReason'] = null;
  issue.markModified('sla');
}

async function completeActiveAssignment(issueId: unknown, now: Date): Promise<void> {
  await Assignment.updateMany(
    { issueId, status: { $in: ['pending', 'accepted', 'in_progress'] } },
    { $set: { status: 'completed', completedAt: now } },
  );
}

function transitionEventType(to: IssueStatus): string {
  switch (to) {
    case 'acknowledged':
      return 'acknowledged';
    case 'assigned':
      return 'assigned';
    case 'in_progress':
      return 'work_started';
    case 'resolved_pending_verification':
      return 'resolution_submitted';
    case 'resolved_verified':
      return 'resolution_confirmed';
    case 'reopened':
      return 'reopened';
    default:
      return 'status_changed';
  }
}

function generatedPublicNote(to: IssueStatus, reason?: string): string {
  if (reason) return reason;
  switch (to) {
    case 'under_review':
      return 'The city team has begun reviewing this report.';
    case 'acknowledged':
      return 'The city team acknowledged this report and will assess it.';
    case 'assigned':
      return 'This report has been assigned to the responsible department.';
    case 'in_progress':
      return 'Work has started on this report.';
    case 'awaiting_information':
      return 'The city team needs more information before proceeding.';
    case 'resolved_pending_verification':
      return 'The department submitted completion evidence. The resolution is awaiting citizen verification.';
    case 'resolved_verified':
      return 'The resolution has been verified.';
    case 'reopened':
      return 'This report has been reopened for further review.';
    case 'rejected':
      return 'This report was rejected after review.';
    case 'closed':
      return 'This report has been closed.';
    case 'closed_unverified':
      return 'The verification window ended without confirmation. This report is closed as unverified.';
    default:
      return 'The report status was updated.';
  }
}

async function notifyForTransition(
  issue: Record<string, any>,
  to: IssueStatus,
  user: AuthUser,
): Promise<void> {
  const base = {
    cityId: String(issue['cityId']),
    issueId: String(issue['_id']),
  };
  const title = `${issue['referenceCode']} - ${issue['title']}`;
  const map: Partial<Record<IssueStatus, { type: 'acknowledged' | 'needs_information' | 'work_started' | 'verification_requested' | 'issue_resolved' | 'issue_reopened' | 'status_changed'; body: string }>> = {
    acknowledged: { type: 'acknowledged', body: 'The city team acknowledged this report.' },
    in_progress: { type: 'work_started', body: 'Work has started on this report.' },
    awaiting_information: { type: 'needs_information', body: 'The city team needs more information about this report.' },
    resolved_pending_verification: {
      type: 'verification_requested',
      body: 'Completion evidence was submitted. Please confirm or challenge the resolution.',
    },
    resolved_verified: { type: 'issue_resolved', body: 'The resolution of this report has been verified.' },
    reopened: { type: 'issue_reopened', body: 'This report was reopened for further review.' },
    rejected: { type: 'status_changed', body: 'This report was reviewed and rejected.' },
    closed: { type: 'issue_resolved', body: 'This report has been closed.' },
    closed_unverified: { type: 'status_changed', body: 'This report was closed without citizen verification.' },
  };
  const entry = map[to];
  if (entry) {
    await notifyIssueStakeholders(issue as never, {
      type: entry.type,
      title,
      body: entry.body,
      excludeUserId: user.id,
    });
  }
}

export async function updateIssueStatus(
  issueId: string,
  input: StatusUpdateInput,
  user: AuthUser,
) {
  const issue = await loadIssueForOps(issueId, user);
  const record = issue as unknown as Record<string, any>;
  if (input.version !== undefined && Number(record['version'] ?? 0) !== input.version) {
    throw new ConflictError('This case changed while you were working. Reload and try again.', 'VERSION_CONFLICT');
  }
  if (input.to === 'merged') {
    throw new ValidationError('Use the merge action so the duplicate decision and history are recorded.');
  }
  if (input.to === 'assigned' && !record['assignmentId']) {
    throw new ValidationError('Use the assignment action to choose a department and assignee.');
  }
  const from = record['status'] as IssueStatus;
  if (from === input.to) throw new ValidationError('The case is already in that status.');

  const evidenceIds = [...new Set(input.evidenceIds)];
  if (evidenceIds.length > 0) {
    await validateMediaOwnership(evidenceIds, user.id, user.cityId, issueId);
  }
  const existingCompletion = Array.isArray(record['completionMediaIds']) ? record['completionMediaIds'].length : 0;
  const hasCompletionEvidence = evidenceIds.length > 0 || existingCompletion > 0;
  const rule = assertTransition({
    from,
    to: input.to,
    role: primaryRole(user),
    permissions: user.permissions,
    reason: input.reason,
    hasCompletionEvidence,
    isAssignedWorker: record['assignedTo'] ? String(record['assignedTo']) === user.id : false,
  });

  const now = new Date();
  if (from === 'awaiting_information' && input.to !== 'awaiting_information') {
    resumePausedSla(record, now);
  }

  if (evidenceIds.length > 0) {
    await attachMediaToIssue({
      mediaIds: evidenceIds,
      userId: user.id,
      cityId: user.cityId,
      issueId,
      stage: 'completion',
    });
    const merged = [...new Set([...(record['completionMediaIds'] ?? []).map(String), ...evidenceIds])];
    record['completionMediaIds'] = merged;
  }

  if (!record['firstActionAt'] && input.to !== 'reopened') record['firstActionAt'] = now;
  record['status'] = input.to;
  record['lastActivityAt'] = now;
  record['version'] = Number(record['version'] ?? 0) + 1;

  if (input.to === 'acknowledged') {
    if (!record['acknowledgedAt']) record['acknowledgedAt'] = now;
    if (record['sla'] && !record['sla'].acknowledgementMetAt) {
      record['sla'].acknowledgementMetAt = now;
      record.markModified('sla');
    }
  }

  if (input.to === 'in_progress') {
    await Assignment.updateMany(
      { issueId: issue._id, status: { $in: ['pending', 'accepted'] } },
      { $set: { status: 'in_progress', acceptedAt: now, startedAt: now } },
    );
  }

  if (input.to === 'awaiting_information') {
    if (record['sla'] && !record['sla'].pausedAt) {
      record['sla'].pausedAt = now;
      record['sla'].pauseReason = input.reason ?? 'Awaiting information from reporter';
      record.markModified('sla');
    }
  }

  if (input.to === 'resolved_pending_verification') {
    const windowDays = await cityVerificationWindowDays(issue.cityId);
    record['resolvedAt'] = now;
    record['verification'] = {
      ...(record['verification'] ?? {}),
      citizenConfirmed: 0,
      citizenChallenged: 0,
      reporterConfirmed: false,
      windowEndsAt: new Date(now.getTime() + windowDays * 24 * 60 * 60 * 1000),
      outcome: 'pending',
    };
    if (record['sla'] && !record['sla'].resolutionMetAt) {
      record['sla'].resolutionMetAt = now;
      record.markModified('sla');
    }
    await completeActiveAssignment(issue._id, now);
  }

  if (input.to === 'resolved_verified') {
    record['verifiedAt'] = now;
    record['verification'] = {
      ...(record['verification'] ?? {}),
      supervisorVerifiedBy: user.id,
      supervisorVerifiedAt: now,
      outcome: 'supervisor_verified',
    };
  }

  if (input.to === 'reopened') {
    record['reopenedAt'] = now;
    record['reopenCount'] = Number(record['reopenCount'] ?? 0) + 1;
    if (record['verification']) {
      record['verification'].windowEndsAt = null;
      record['verification'].outcome = 'challenged';
    }
  }

  if (input.to === 'closed' || input.to === 'closed_unverified') {
    record['closedAt'] = now;
    if (input.to === 'closed_unverified' && record['verification']) {
      record['verification'].outcome = 'closed_unverified';
    }
  }

  await issue.save();

  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: transitionEventType(input.to),
    fromStatus: from,
    toStatus: input.to,
    actor: user,
    publicNote: input.publicNote ?? generatedPublicNote(input.to, input.reason),
    internalNote: input.internalNote ?? input.completionSummary ?? null,
    reasonCode: input.reason ? 'STATUS_REASON' : null,
    evidenceIds,
    source: user.roles.includes('field_worker') ? 'field_worker' : 'operator',
    metadata: { transitionLabel: rule.label },
  });

  await notifyForTransition(record, input.to, user);
  await recordUserAudit(user, {
    action: `issue.status.${input.to}`,
    resourceType: 'Issue',
    resourceId: issueId,
    cityId: String(issue.cityId),
    beforeSummary: { status: from },
    afterSummary: { status: input.to, reason: input.reason ?? null },
  } as never);

  return getIssueDetail(issueId, user, { staffAccess: true, includeInternal: true });
}

export async function assignIssue(issueId: string, input: AssignIssueInput, user: AuthUser) {
  const issue = await loadIssueForOps(issueId, user);
  const record = issue as unknown as Record<string, any>;
  if (!user.permissions.includes('issue:assign')) throw new ForbiddenError();

  const department = await Department.findOne({ _id: input.departmentId, cityId: user.cityId, isActive: true }).lean();
  if (!department) throw new ValidationError('The selected department is not available.');
  if (user.roles.includes('department_operator') && !user.departmentIds.includes(String(department._id))) {
    throw new ForbiddenError('You can only assign work within your department.');
  }

  let team: Record<string, any> | null = null;
  if (input.teamId) {
    const found = await Team.findOne({ _id: input.teamId, cityId: user.cityId, departmentId: department._id, isActive: true }).lean();
    if (!found) throw new ValidationError('The selected team is not available in this department.');
    team = found as unknown as Record<string, any>;
  }

  let assignee: Record<string, any> | null = null;
  if (input.assigneeId) {
    const found = await User.findOne({ _id: input.assigneeId, cityId: user.cityId, isActive: true }).lean();
    if (!found) throw new ValidationError('The selected assignee is not available.');
    const roles = (found.roles ?? []) as Role[];
    if (!roles.some((role) => STAFF_ROLES.includes(role))) {
      throw new ValidationError('Choose a staff member for assignment.');
    }
    const belongsToDepartment =
      (found.departmentIds ?? []).map(String).includes(String(department._id)) ||
      roles.includes('supervisor') ||
      roles.includes('city_admin');
    if (!belongsToDepartment) throw new ValidationError('The selected assignee does not belong to this department.');
    assignee = found as unknown as Record<string, any>;
  }

  const now = new Date();
  const from = record['status'] as IssueStatus;
  if (!['submitted', 'under_review', 'acknowledged', 'assigned', 'reopened', 'in_progress'].includes(from)) {
    throw new ValidationError('This case cannot be assigned in its current status.');
  }

  if (from === 'submitted' || from === 'under_review') {
    record['status'] = 'acknowledged';
    if (!record['acknowledgedAt']) record['acknowledgedAt'] = now;
    if (record['sla'] && !record['sla'].acknowledgementMetAt) {
      record['sla'].acknowledgementMetAt = now;
      record.markModified('sla');
    }
    await addIssueEvent({
      issueId: String(issue._id),
      cityId: String(issue.cityId),
      eventType: 'acknowledged',
      fromStatus: from,
      toStatus: 'acknowledged',
      actor: user,
      publicNote: 'The city team acknowledged this report and assigned it for action.',
      source: 'operator',
    });
  }

  await Assignment.updateMany(
    { issueId: issue._id, status: { $in: ['pending', 'accepted', 'in_progress'] } },
    { $set: { status: 'cancelled', cancelledAt: now } },
  );

  const assignment = await Assignment.create({
    issueId: issue._id,
    cityId: issue.cityId,
    departmentId: department._id,
    teamId: team?._id ?? null,
    assigneeId: assignee?._id ?? null,
    assignedBy: user.id,
    status: 'pending',
    note: input.note ?? null,
  });

  record['assignedDepartmentId'] = department._id;
  record['assignedTeamId'] = team?._id ?? null;
  record['assignedTo'] = assignee?._id ?? null;
  record['assignmentId'] = assignment._id;
  record['status'] = 'assigned';
  record['lastActivityAt'] = now;
  record['version'] = Number(record['version'] ?? 0) + 1;
  if (!record['firstActionAt']) record['firstActionAt'] = now;
  if (input.priority) {
    record['priority'] = input.priority;
    record['priorityReason'] = input.reason ?? 'Set during assignment.';
  }
  await issue.save();

  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: 'assigned',
    fromStatus: from,
    toStatus: 'assigned',
    actor: user,
    publicNote: `Assigned to ${department.name}${team ? ` (${team['name']})` : ''}.`,
    internalNote: assignee ? `Assigned to ${assignee['displayName']}. ${input.note ?? ''}`.trim() : input.note ?? null,
    source: 'operator',
  });

  if (assignee) {
    await notifyUsers([String(assignee['_id'])], {
      type: 'assigned',
      title: `New assignment: ${issue.referenceCode}`,
      body: `You were assigned "${issue.title}" in ${department.name}.`,
      cityId: String(issue.cityId),
      issueId: String(issue._id),
      data: { issueId: String(issue._id), assignmentId: String(assignment._id), referenceCode: issue.referenceCode },
    });
  }

  await notifyIssueStakeholders(issue as never, {
    type: 'status_changed',
    title: `${issue.referenceCode} was assigned`,
    body: `Your report "${issue.title}" was assigned to ${department.name}.`,
    excludeUserId: user.id,
  });

  await recordUserAudit(user, {
    action: 'issue.assigned',
    resourceType: 'Issue',
    resourceId: issueId,
    cityId: String(issue.cityId),
    afterSummary: {
      departmentId: String(department._id),
      teamId: team ? String(team['_id']) : null,
      assigneeId: assignee ? String(assignee['_id']) : null,
    },
  } as never);

  return getIssueDetail(issueId, user, { staffAccess: true, includeInternal: true });
}

export async function addOperationsNote(
  issueId: string,
  input: { publicNote?: string; internalNote?: string },
  user: AuthUser,
) {
  const issue = await loadIssueForOps(issueId, user);
  const now = new Date();
  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: 'note_added',
    actor: user,
    publicNote: input.publicNote ? cleanMultiline(input.publicNote, 2000) : null,
    internalNote: input.internalNote ? cleanMultiline(input.internalNote, 4000) : null,
    source: user.roles.includes('field_worker') ? 'field_worker' : 'operator',
  });
  await Issue.updateOne(
    { _id: issue._id },
    { $set: { lastActivityAt: now }, $inc: { version: 1 } },
  );
  if (input.publicNote) {
    await notifyIssueStakeholders(issue as never, {
      type: 'comment',
      title: `${issue.referenceCode} has a new update`,
      body: input.publicNote.slice(0, 500),
      excludeUserId: user.id,
    });
  }
  await recordUserAudit(user, {
    action: 'issue.note_added',
    resourceType: 'Issue',
    resourceId: issueId,
    cityId: String(issue.cityId),
    afterSummary: { public: Boolean(input.publicNote), internal: Boolean(input.internalNote) },
  } as never);
  return getIssueDetail(issueId, user, { staffAccess: true, includeInternal: true });
}

export async function addOperationsEvidence(
  issueId: string,
  input: { mediaIds: string[]; note?: string; isPublic: boolean },
  user: AuthUser,
) {
  const issue = await loadIssueForOps(issueId, user);
  const record = issue as unknown as Record<string, any>;
  await validateMediaOwnership(input.mediaIds, user.id, user.cityId, issueId);
  await attachMediaToIssue({
    mediaIds: input.mediaIds,
    userId: user.id,
    cityId: user.cityId,
    issueId,
    stage: 'completion',
  });
  record['completionMediaIds'] = [...new Set([...(record['completionMediaIds'] ?? []).map(String), ...input.mediaIds])];
  record['lastActivityAt'] = new Date();
  record['version'] = Number(record['version'] ?? 0) + 1;
  await issue.save();

  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: 'evidence_added',
    actor: user,
    publicNote: input.isPublic ? input.note ?? 'New work evidence was added.' : null,
    internalNote: input.isPublic ? null : input.note ?? 'Internal work evidence uploaded.',
    evidenceIds: input.mediaIds,
    source: user.roles.includes('field_worker') ? 'field_worker' : 'operator',
  });
  if (input.isPublic) {
    await notifyIssueStakeholders(issue as never, {
      type: 'evidence_uploaded',
      title: `${issue.referenceCode} has new work evidence`,
      body: input.note ?? 'The department added new work evidence.',
      excludeUserId: user.id,
    });
  }
  await recordUserAudit(user, {
    action: 'issue.evidence_added',
    resourceType: 'Issue',
    resourceId: issueId,
    cityId: String(issue.cityId),
    afterSummary: { mediaIds: input.mediaIds, public: input.isPublic },
  } as never);
  return getIssueDetail(issueId, user, { staffAccess: true, includeInternal: true });
}

export async function escalateIssue(
  issueId: string,
  input: { reason: string; toRole: 'supervisor' | 'city_admin'; internalNote?: string },
  user: AuthUser,
) {
  const issue = await loadIssueForOps(issueId, user);
  const record = issue as unknown as Record<string, any>;
  const now = new Date();
  const level = Number(record['sla']?.escalatedLevel ?? 0) + 1;
  if (record['sla']) {
    record['sla'].escalatedLevel = level;
    record['sla'].lastEscalatedAt = now;
    record.markModified('sla');
  }
  record['lastActivityAt'] = now;
  record['version'] = Number(record['version'] ?? 0) + 1;
  await issue.save();

  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: 'escalated',
    actor: user,
    publicNote: 'This case was escalated for senior review.',
    internalNote: input.internalNote ?? input.reason,
    reasonCode: 'MANUAL_ESCALATION',
    source: 'operator',
    metadata: { level, toRole: input.toRole },
  });

  await notifyStaffRoles({
    cityId: String(issue.cityId),
    roles: [input.toRole],
    departmentId: record['assignedDepartmentId'] ? String(record['assignedDepartmentId']) : null,
    payload: {
      type: 'sla_escalation',
      title: `Escalated: ${issue.referenceCode}`,
      body: input.reason,
      cityId: String(issue.cityId),
      issueId: String(issue._id),
      data: { issueId: String(issue._id), referenceCode: issue.referenceCode, level },
    },
  });

  await recordUserAudit(user, {
    action: 'issue.escalated',
    resourceType: 'Issue',
    resourceId: issueId,
    cityId: String(issue.cityId),
    afterSummary: { level, toRole: input.toRole, reason: input.reason },
  } as never);
  return getIssueDetail(issueId, user, { staffAccess: true, includeInternal: true });
}

export async function mergeIssue(
  issueId: string,
  input: { targetIssueId: string; reason: string },
  user: AuthUser,
) {
  if (issueId === input.targetIssueId) throw new ValidationError('Choose a different report to merge into.');
  const issue = await loadIssueForOps(issueId, user);
  const target = await Issue.findById(input.targetIssueId);
  if (!target) throw new NotFoundError('Target issue');
  if (String(target.cityId) !== String(issue.cityId)) throw new ForbiddenError('Both reports must belong to the same city.');
  if (target.status === 'merged') throw new ValidationError('The target report is itself merged. Choose the canonical report.');
  if (!user.permissions.includes('issue:merge')) throw new ForbiddenError();

  const now = new Date();
  const sourceRecord = issue as unknown as Record<string, any>;
  const targetRecord = target as unknown as Record<string, any>;
  if (sourceRecord['status'] === 'merged') throw new ValidationError('This report is already merged.');
  const sourceStatus = sourceRecord['status'] as IssueStatus;

  const sourceMedia = [
    ...(sourceRecord['mediaIds'] ?? []).map(String),
    ...(sourceRecord['completionMediaIds'] ?? []).map(String),
  ];
  if (sourceMedia.length > 0) {
    await Media.updateMany({ _id: { $in: sourceMedia } }, { $set: { issueId: target._id } });
    await Issue.updateOne(
      { _id: target._id },
      { $addToSet: { mediaIds: { $each: sourceRecord['mediaIds'] ?? [] } } },
    );
    await Issue.updateOne(
      { _id: target._id },
      { $addToSet: { completionMediaIds: { $each: sourceRecord['completionMediaIds'] ?? [] } } },
    );
  }

  await Observation.updateMany({ issueId: issue._id }, { $set: { issueId: target._id } });
  const follows = await Follow.find({ issueId: issue._id }).lean();
  for (const follow of follows) {
    await Follow.updateOne(
      { userId: follow.userId, issueId: target._id },
      { $setOnInsert: { userId: follow.userId, issueId: target._id, cityId: target.cityId, createdAt: now } },
      { upsert: true },
    );
  }
  await Follow.deleteMany({ issueId: issue._id });
  await Issue.updateOne(
    { _id: target._id },
    {
      $inc: {
        followCount: follows.length,
        observationCount: Number(sourceRecord['observationCount'] ?? 0),
        confirmationCount: Number(sourceRecord['confirmationCount'] ?? 0),
      },
      $addToSet: { relatedIssueIds: issue._id },
      $set: { lastActivityAt: now },
    },
  );

  sourceRecord['status'] = 'merged';
  sourceRecord['duplicateOf'] = target._id;
  sourceRecord['mergeHistory'] = [
    ...(sourceRecord['mergeHistory'] ?? []),
    {
      mergedIssueId: target._id,
      mergedReferenceCode: target.referenceCode,
      mergedBy: user.id,
      reason: input.reason,
      mergedAt: now,
    },
  ];
  sourceRecord['lastActivityAt'] = now;
  sourceRecord['version'] = Number(sourceRecord['version'] ?? 0) + 1;
  await issue.save();

  targetRecord['mergeHistory'] = [
    ...(targetRecord['mergeHistory'] ?? []),
    {
      mergedIssueId: issue._id,
      mergedReferenceCode: issue.referenceCode,
      mergedBy: user.id,
      reason: input.reason,
      mergedAt: now,
    },
  ];
  targetRecord['lastActivityAt'] = now;
  await target.save();

  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: 'merged',
    fromStatus: sourceStatus,
    toStatus: 'merged',
    actor: user,
    publicNote: `This report was merged into ${target.referenceCode} after review.`,
    internalNote: input.reason,
    source: 'operator',
  });
  await addIssueEvent({
    issueId: String(target._id),
    cityId: String(target.cityId),
    eventType: 'merged',
    actor: user,
    publicNote: `${issue.referenceCode} was merged into this report.`,
    internalNote: input.reason,
    source: 'operator',
  });

  await DuplicateDecision.create({
    cityId: issue.cityId,
    issueId: issue._id,
    candidateIssueId: target._id,
    decision: 'merged',
    decidedBy: user.id,
    decidedByRole: primaryRole(user),
    note: input.reason,
  });

  await notifyIssueStakeholders(issue as never, {
    type: 'status_changed',
    title: `${issue.referenceCode} was merged`,
    body: `This report was merged into ${target.referenceCode}. Follow the canonical report for updates.`,
    excludeUserId: user.id,
  });

  await recordUserAudit(user, {
    action: 'issue.merged',
    resourceType: 'Issue',
    resourceId: issueId,
    cityId: String(issue.cityId),
    afterSummary: { targetIssueId: input.targetIssueId, reason: input.reason },
  } as never);

  return getIssueDetail(String(target._id), user, { staffAccess: true, includeInternal: true });
}

export async function recordDuplicateDecision(
  issueId: string,
  input: { candidateIssueId: string; decision: 'linked' | 'separate'; note?: string },
  user: AuthUser,
) {
  const issue = await loadIssueForOps(issueId, user);
  const candidate = await Issue.findOne({ _id: input.candidateIssueId, cityId: issue.cityId }).select('_id referenceCode').lean();
  if (!candidate) throw new NotFoundError('Candidate issue');
  const now = new Date();
  await DuplicateDecision.create({
    cityId: issue.cityId,
    issueId: issue._id,
    candidateIssueId: candidate._id,
    decision: input.decision,
    decidedBy: user.id,
    decidedByRole: primaryRole(user),
    note: input.note ?? null,
  });
  await Issue.updateOne(
    { _id: issue._id },
    {
      $set: {
        duplicateDecision: {
          candidateIssueId: candidate._id,
          decision: input.decision,
          score: null,
          decidedBy: user.id,
          decidedAt: now,
          note: input.note ?? null,
        },
        ...(input.decision === 'linked' ? {} : {}),
      },
      ...(input.decision === 'linked' ? { $addToSet: { relatedIssueIds: candidate._id } } : {}),
    },
  );
  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: 'note_added',
    actor: user,
    internalNote: `Duplicate review: marked ${input.decision} against ${candidate.referenceCode}. ${input.note ?? ''}`.trim(),
    source: 'operator',
  });
  await recordUserAudit(user, {
    action: `issue.duplicate.${input.decision}`,
    resourceType: 'Issue',
    resourceId: issueId,
    cityId: String(issue.cityId),
    afterSummary: { candidateIssueId: input.candidateIssueId, decision: input.decision },
  } as never);
  return getIssueDetail(issueId, user, { staffAccess: true, includeInternal: true });
}

export async function verifyIssueResolution(
  issueId: string,
  input: { note: string; evidenceIds: string[] },
  user: AuthUser,
) {
  const issue = await loadIssueForOps(issueId, user);
  const record = issue as unknown as Record<string, any>;
  if (record['status'] !== 'resolved_pending_verification') {
    throw new ValidationError('Only a resolution awaiting verification can be verified.');
  }
  if (!user.permissions.includes('issue:verify_resolution')) throw new ForbiddenError();
  const evidenceIds = [...new Set(input.evidenceIds)];
  if (evidenceIds.length > 0) {
    await validateMediaOwnership(evidenceIds, user.id, user.cityId, issueId);
    await attachMediaToIssue({
      mediaIds: evidenceIds,
      userId: user.id,
      cityId: user.cityId,
      issueId,
      stage: 'completion',
    });
  }
  const now = new Date();
  record['status'] = 'resolved_verified';
  record['verifiedAt'] = now;
  record['lastActivityAt'] = now;
  record['version'] = Number(record['version'] ?? 0) + 1;
  record['verification'] = {
    ...(record['verification'] ?? {}),
    supervisorVerifiedBy: user.id,
    supervisorVerifiedAt: now,
    outcome: 'supervisor_verified',
    windowEndsAt: null,
  };
  await issue.save();

  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: 'resolution_confirmed',
    fromStatus: 'resolved_pending_verification',
    toStatus: 'resolved_verified',
    actor: user,
    publicNote: input.note,
    evidenceIds,
    source: 'operator',
  });
  await notifyIssueStakeholders(issue as never, {
    type: 'issue_resolved',
    title: `Resolution verified: ${issue.referenceCode}`,
    body: `A supervisor verified the resolution of "${issue.title}".`,
    excludeUserId: user.id,
  });
  await recordUserAudit(user, {
    action: 'issue.resolution_verified',
    resourceType: 'Issue',
    resourceId: issueId,
    cityId: String(issue.cityId),
    afterSummary: { note: input.note },
  } as never);
  return getIssueDetail(issueId, user, { staffAccess: true, includeInternal: true });
}

export async function reopenIssue(
  issueId: string,
  input: { reason: string; mediaIds: string[] },
  user: AuthUser,
) {
  const issue = await loadIssueForOps(issueId, user);
  const record = issue as unknown as Record<string, any>;
  if (!user.permissions.includes('issue:reopen')) throw new ForbiddenError();
  const from = record['status'] as IssueStatus;
  if (!['resolved_pending_verification', 'resolved_verified', 'closed', 'closed_unverified', 'rejected'].includes(from)) {
    throw new ValidationError('This case cannot be reopened from its current status.');
  }
  const mediaIds = [...new Set(input.mediaIds)];
  if (mediaIds.length > 0) {
    await validateMediaOwnership(mediaIds, user.id, user.cityId, issueId);
    await attachMediaToIssue({
      mediaIds,
      userId: user.id,
      cityId: user.cityId,
      issueId,
      stage: 'observation',
    });
  }
  const now = new Date();
  record['status'] = 'reopened';
  record['reopenedAt'] = now;
  record['reopenCount'] = Number(record['reopenCount'] ?? 0) + 1;
  record['lastActivityAt'] = now;
  record['version'] = Number(record['version'] ?? 0) + 1;
  if (record['verification']) {
    record['verification'].windowEndsAt = null;
    record['verification'].outcome = 'challenged';
  }
  await issue.save();

  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: 'reopened',
    fromStatus: from,
    toStatus: 'reopened',
    actor: user,
    publicNote: input.reason,
    evidenceIds: mediaIds,
    source: 'operator',
  });
  await notifyIssueStakeholders(issue as never, {
    type: 'issue_reopened',
    title: `Reopened: ${issue.referenceCode}`,
    body: input.reason,
    excludeUserId: user.id,
  });
  await recordUserAudit(user, {
    action: 'issue.reopened',
    resourceType: 'Issue',
    resourceId: issueId,
    cityId: String(issue.cityId),
    beforeSummary: { status: from },
    afterSummary: { status: 'reopened', reason: input.reason },
  } as never);
  return getIssueDetail(issueId, user, { staffAccess: true, includeInternal: true });
}

export async function requestInformation(
  issueId: string,
  input: { reason: string; internalNote?: string },
  user: AuthUser,
) {
  const issue = await loadIssueForOps(issueId, user);
  const record = issue as unknown as Record<string, any>;
  const from = record['status'] as IssueStatus;
  assertTransition({
    from,
    to: 'awaiting_information',
    role: primaryRole(user),
    permissions: user.permissions,
    reason: input.reason,
    isAssignedWorker: record['assignedTo'] ? String(record['assignedTo']) === user.id : false,
  });
  const now = new Date();
  record['status'] = 'awaiting_information';
  record['lastActivityAt'] = now;
  record['version'] = Number(record['version'] ?? 0) + 1;
  if (record['sla'] && !record['sla'].pausedAt) {
    record['sla'].pausedAt = now;
    record['sla'].pauseReason = 'Awaiting information from reporter';
    record.markModified('sla');
  }
  await issue.save();
  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: 'status_changed',
    fromStatus: from,
    toStatus: 'awaiting_information',
    actor: user,
    publicNote: input.reason,
    internalNote: input.internalNote ?? null,
    reasonCode: 'INFO_REQUESTED',
    source: 'operator',
  });
  await notifyIssueStakeholders(issue as never, {
    type: 'needs_information',
    title: `Information needed: ${issue.referenceCode}`,
    body: input.reason,
    excludeUserId: user.id,
  });
  await recordUserAudit(user, {
    action: 'issue.information_requested',
    resourceType: 'Issue',
    resourceId: issueId,
    cityId: String(issue.cityId),
    afterSummary: { reason: input.reason },
  } as never);
  return getIssueDetail(issueId, user, { staffAccess: true, includeInternal: true });
}

export async function updatePriority(
  issueId: string,
  input: { priority: 'low' | 'normal' | 'high' | 'urgent'; reason: string },
  user: AuthUser,
) {
  const issue = await loadIssueForOps(issueId, user);
  const record = issue as unknown as Record<string, any>;
  if (!user.permissions.includes('issue:classify')) throw new ForbiddenError();
  const before = record['priority'] as string;
  record['priority'] = input.priority;
  record['priorityReason'] = input.reason;
  record['lastActivityAt'] = new Date();
  record['version'] = Number(record['version'] ?? 0) + 1;
  await issue.save();
  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: 'priority_changed',
    actor: user,
    publicNote: `Priority changed from ${before} to ${input.priority}.`,
    internalNote: input.reason,
    reasonCode: 'PRIORITY_CHANGED',
    source: 'operator',
  });
  await recordUserAudit(user, {
    action: 'issue.priority_changed',
    resourceType: 'Issue',
    resourceId: issueId,
    cityId: String(issue.cityId),
    beforeSummary: { priority: before },
    afterSummary: { priority: input.priority, reason: input.reason },
  } as never);
  return getIssueDetail(issueId, user, { staffAccess: true, includeInternal: true });
}

export async function listMyAssignments(
  user: AuthUser,
  query: { status: string; page: number; pageSize: number },
) {
  const filter: Record<string, any> = { assigneeId: user.id };
  if (query.status !== 'all') filter['status'] = query.status;
  const [assignments, total] = await Promise.all([
    Assignment.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .lean(),
    Assignment.countDocuments(filter),
  ]);
  const issueIds = assignments.map((assignment) => assignment.issueId);
  const issues = await Issue.find({ _id: { $in: issueIds } })
    .populate(QUEUE_POPULATE as never)
    .lean();
  const byId = new Map(issues.map((issue) => [String(issue._id), issue]));
  const items = assignments
    .map((assignment) => {
      const issue = byId.get(String(assignment.issueId));
      if (!issue) return null;
      const record = issue as unknown as Record<string, any>;
      return {
        assignment: {
          id: String(assignment._id),
          status: assignment.status,
          note: assignment.note ?? null,
          declineReason: assignment.declineReason ?? null,
          acceptedAt: assignment.acceptedAt ? new Date(assignment.acceptedAt).toISOString() : null,
          startedAt: assignment.startedAt ? new Date(assignment.startedAt).toISOString() : null,
          completedAt: assignment.completedAt ? new Date(assignment.completedAt).toISOString() : null,
          createdAt: new Date(assignment.createdAt ?? Date.now()).toISOString(),
        },
        issue: {
          ...toIssueSummary(issue, { staffAccess: true }),
          version: Number(record['version'] ?? 0),
        } satisfies OperationsQueueItem,
      };
    })
    .filter(Boolean);
  return { items, total, page: query.page, pageSize: query.pageSize };
}

export async function acceptAssignment(assignmentId: string, user: AuthUser) {
  const assignment = await Assignment.findById(assignmentId);
  if (!assignment) throw new NotFoundError('Assignment');
  if (String(assignment.assigneeId) !== user.id) throw new ForbiddenError('This task is not assigned to you.');
  if (assignment.status !== 'pending') throw new ValidationError('This assignment is no longer pending.');
  assignment.status = 'accepted';
  assignment.acceptedAt = new Date();
  await assignment.save();
  await recordUserAudit(user, {
    action: 'assignment.accepted',
    resourceType: 'Assignment',
    resourceId: assignmentId,
    cityId: String(assignment.cityId),
  } as never);
  return { message: 'Assignment accepted.' };
}

export async function declineAssignment(assignmentId: string, reason: string, user: AuthUser) {
  const assignment = await Assignment.findById(assignmentId);
  if (!assignment) throw new NotFoundError('Assignment');
  if (String(assignment.assigneeId) !== user.id) throw new ForbiddenError('This task is not assigned to you.');
  if (!['pending', 'accepted'].includes(assignment.status)) throw new ValidationError('This assignment can no longer be declined.');
  const now = new Date();
  assignment.status = 'declined';
  assignment.declineReason = reason;
  assignment.cancelledAt = now;
  await assignment.save();

  const issue = await Issue.findById(assignment.issueId);
  if (issue) {
    const record = issue as unknown as Record<string, any>;
    if (record['assignmentId'] && String(record['assignmentId']) === String(assignment._id)) {
      record['assignedTo'] = null;
      record['assignmentId'] = null;
      record['assignedTeamId'] = null;
      record['status'] = 'acknowledged';
      record['lastActivityAt'] = now;
      record['version'] = Number(record['version'] ?? 0) + 1;
      await issue.save();
      await addIssueEvent({
        issueId: String(issue._id),
        cityId: String(issue.cityId),
        eventType: 'unassigned',
        fromStatus: 'assigned',
        toStatus: 'acknowledged',
        actor: user,
        publicNote: 'The assignment was returned to the department queue for reassignment.',
        internalNote: `Declined by field worker. Reason: ${reason}`,
        source: 'field_worker',
      });
      await notifyStaffRoles({
        cityId: String(issue.cityId),
        roles: ['supervisor', 'city_admin'],
        departmentId: String(assignment.departmentId),
        payload: {
          type: 'assigned',
          title: `Assignment declined: ${issue.referenceCode}`,
          body: `A field worker declined "${issue.title}". Reassign the case.`,
          cityId: String(issue.cityId),
          issueId: String(issue._id),
          data: { issueId: String(issue._id), assignmentId, referenceCode: issue.referenceCode },
        },
      });
    }
  }
  await recordUserAudit(user, {
    action: 'assignment.declined',
    resourceType: 'Assignment',
    resourceId: assignmentId,
    cityId: String(assignment.cityId),
    afterSummary: { reason },
  } as never);
  return { message: 'Assignment declined and returned to the queue.' };
}

export async function startAssignment(assignmentId: string, user: AuthUser) {
  const assignment = await Assignment.findById(assignmentId);
  if (!assignment) throw new NotFoundError('Assignment');
  if (String(assignment.assigneeId) !== user.id) throw new ForbiddenError('This task is not assigned to you.');
  if (!['pending', 'accepted'].includes(assignment.status)) throw new ValidationError('This assignment cannot be started.');
  const issue = await Issue.findById(assignment.issueId);
  if (!issue) throw new NotFoundError('Issue');
  if (issue.status !== 'assigned' && issue.status !== 'reopened') {
    throw new ValidationError('The case is not in an assigned state.');
  }
  const now = new Date();
  assignment.status = 'in_progress';
  assignment.acceptedAt = assignment.acceptedAt ?? now;
  assignment.startedAt = now;
  await assignment.save();

  const record = issue as unknown as Record<string, any>;
  const from = record['status'] as IssueStatus;
  record['status'] = 'in_progress';
  record['lastActivityAt'] = now;
  record['version'] = Number(record['version'] ?? 0) + 1;
  if (!record['firstActionAt']) record['firstActionAt'] = now;
  await issue.save();

  await addIssueEvent({
    issueId: String(issue._id),
    cityId: String(issue.cityId),
    eventType: 'work_started',
    fromStatus: from,
    toStatus: 'in_progress',
    actor: user,
    publicNote: 'Field work has started on this report.',
    source: 'field_worker',
  });
  await notifyIssueStakeholders(issue as never, {
    type: 'work_started',
    title: `Work started: ${issue.referenceCode}`,
    body: `Field work has started on "${issue.title}".`,
    excludeUserId: user.id,
  });
  await recordUserAudit(user, {
    action: 'assignment.started',
    resourceType: 'Assignment',
    resourceId: assignmentId,
    cityId: String(assignment.cityId),
  } as never);
  return { message: 'Work started.' };
}

export async function listAssignableStaff(
  user: AuthUser,
  query: { departmentId?: string; wardId?: string; q?: string },
) {
  const filter: Record<string, any> = {
    cityId: user.cityId,
    isActive: true,
    roles: { $in: STAFF_ROLES },
  };
  if (query.departmentId) filter['departmentIds'] = query.departmentId;
  if (query.wardId) filter['wardIds'] = query.wardId;
  if (query.q) filter['displayName'] = new RegExp(escapeRegex(query.q), 'i');
  if (user.roles.includes('department_operator')) {
    filter['departmentIds'] = { $in: user.departmentIds };
  }
  const staff = await User.find(filter).select('displayName roles departmentIds wardIds').sort({ displayName: 1 }).limit(100).lean();
  return staff.map((member) => ({
    id: String(member._id),
    displayName: member.displayName,
    roles: member.roles,
    departmentIds: (member.departmentIds ?? []).map(String),
    wardIds: (member.wardIds ?? []).map(String),
  }));
}

export async function getOperationsIssue(issueId: string, user: AuthUser) {
  const issue = await loadIssueForOps(issueId, user);
  return getIssueDetail(String(issue._id), user, { staffAccess: true, includeInternal: true });
}

export { priorityRank };
