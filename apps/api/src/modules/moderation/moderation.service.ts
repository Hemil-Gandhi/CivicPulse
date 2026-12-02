import mongoose from 'mongoose';
import type { AuthUser } from '../../types/express';
import { ForbiddenError, NotFoundError, ValidationError } from '../../common/errors/AppError';
import { asRecord, idOf, isoDate } from '../../common/utils/lean';
import { cleanMultiline } from '../../common/utils/sanitize';
import { Issue, Media, ModerationCase, Observation } from '../../models';
import { addIssueEvent } from '../../services/issueEvent.service';
import { notifyIssueStakeholders } from '../issues/issue.service';
import { notifyUsers } from '../../services/notification.service';
import { recordUserAudit } from '../../services/audit.service';

export interface ModerationActionInput {
  action:
    | 'dismiss'
    | 'hide_issue'
    | 'restrict_issue'
    | 'restore_issue'
    | 'hide_observation'
    | 'restore_observation'
    | 'reject_media'
    | 'approve_media'
    | 'resolve';
  note: string;
}

function assertModerator(user: AuthUser): void {
  if (!user.permissions.includes('issue:moderate') && !user.permissions.includes('settings:manage')) {
    throw new ForbiddenError('Moderation access is limited to authorised staff.');
  }
}

export async function listModerationCases(
  user: AuthUser,
  query: { status?: string; page: number; pageSize: number },
) {
  assertModerator(user);
  const filter: Record<string, unknown> = { cityId: user.cityId };
  if (query.status && query.status !== 'all') filter['status'] = query.status;
  const [docs, total, openCount] = await Promise.all([
    ModerationCase.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .populate([
        { path: 'issueId', select: 'referenceCode title status moderationStatus' },
        { path: 'reportedBy', select: 'displayName' },
        { path: 'moderatorId', select: 'displayName' },
      ] as never)
      .lean(),
    ModerationCase.countDocuments(filter),
    ModerationCase.countDocuments({ cityId: user.cityId, status: { $in: ['open', 'in_review'] } }),
  ]);
  return {
    items: docs.map((doc) => {
      const record = doc as unknown as Record<string, any>;
      return {
        id: String(doc._id),
        targetType: doc.targetType,
        targetId: doc.targetId,
        reason: doc.reason,
        details: doc.details ?? null,
        status: doc.status,
        actionTaken: doc.actionTaken ?? null,
        moderatorNote: doc.moderatorNote ?? null,
        resolvedAt: isoDate(doc.resolvedAt),
        createdAt: isoDate(doc.createdAt),
        issue: record['issueId']
          ? {
              id: idOf(record['issueId']),
              referenceCode: String(record['issueId'].referenceCode ?? ''),
              title: String(record['issueId'].title ?? ''),
              status: String(record['issueId'].status ?? ''),
              moderationStatus: String(record['issueId'].moderationStatus ?? 'visible'),
            }
          : null,
        reportedBy: record['reportedBy']?.displayName ? String(record['reportedBy'].displayName) : null,
        moderator: record['moderatorId']?.displayName ? String(record['moderatorId'].displayName) : null,
      };
    }),
    total,
    page: query.page,
    pageSize: query.pageSize,
    openCount,
  };
}

export async function actOnModerationCase(
  user: AuthUser,
  caseId: string,
  input: ModerationActionInput,
) {
  assertModerator(user);
  if (!mongoose.isValidObjectId(caseId)) throw new NotFoundError('Moderation case');
  const moderationCase = await ModerationCase.findById(caseId);
  if (!moderationCase) throw new NotFoundError('Moderation case');
  if (String(moderationCase.cityId) !== user.cityId) throw new ForbiddenError();
  if (['resolved', 'dismissed'].includes(moderationCase.status)) {
    throw new ValidationError('This moderation case has already been closed.');
  }

  const now = new Date();
  const note = cleanMultiline(input.note, 2000);
  const issue = moderationCase.issueId ? await Issue.findById(moderationCase.issueId) : null;
  let actionTaken: string = input.action;

  if (input.action === 'hide_issue' || input.action === 'restrict_issue' || input.action === 'restore_issue') {
    if (!issue) throw new NotFoundError('Issue');
    const nextStatus = input.action === 'hide_issue' ? 'hidden' : input.action === 'restrict_issue' ? 'restricted' : 'visible';
    issue.moderationStatus = nextStatus;
    issue.lastActivityAt = now;
    issue.version = Number(issue.version ?? 0) + 1;
    if (input.action !== 'restore_issue') {
      issue.moderationFlags = [...new Set([...(issue.moderationFlags ?? []), `moderation:${input.action}`])];
    }
    await issue.save();
    await addIssueEvent({
      issueId: String(issue._id),
      cityId: String(issue.cityId),
      eventType: 'moderated',
      actor: user,
      publicNote:
        input.action === 'restore_issue'
          ? 'This report is visible again after moderation review.'
          : input.action === 'hide_issue'
            ? 'This report is hidden from public view pending moderation review.'
            : 'Public details are temporarily limited during moderation review.',
      internalNote: note,
      reasonCode: input.action.toUpperCase(),
      source: 'operator',
    });
    await notifyIssueStakeholders(issue as never, {
      type: 'moderation',
      title: `Moderation update: ${issue.referenceCode}`,
      body:
        input.action === 'restore_issue'
          ? 'Your report is visible again after moderation review.'
          : 'Your report is under moderation review. Public visibility may be limited while a moderator checks it.',
      excludeUserId: user.id,
    });
  } else if (input.action === 'hide_observation' || input.action === 'restore_observation') {
    if (!mongoose.isValidObjectId(moderationCase.targetId)) throw new ValidationError('The observation target is invalid.');
    const observation = await Observation.findById(moderationCase.targetId);
    if (!observation) throw new NotFoundError('Observation');
    observation.moderationStatus = input.action === 'hide_observation' ? 'hidden' : 'visible';
    await observation.save();
    if (issue) {
      await addIssueEvent({
        issueId: String(issue._id),
        cityId: String(issue.cityId),
        eventType: 'moderated',
        actor: user,
        publicNote: input.action === 'hide_observation' ? 'A community observation was hidden after review.' : 'A community observation was restored after review.',
        internalNote: note,
        reasonCode: input.action.toUpperCase(),
        source: 'operator',
      });
    }
    await notifyUsers([String(observation.userId)], {
      type: 'moderation',
      title: 'Your observation was reviewed',
      body: input.action === 'hide_observation' ? 'A moderator hid one of your observations after review.' : 'A moderator restored one of your observations.',
      cityId: String(observation.cityId),
      issueId: observation.issueId ? String(observation.issueId) : null,
    });
  } else if (input.action === 'reject_media' || input.action === 'approve_media') {
    if (!mongoose.isValidObjectId(moderationCase.targetId)) throw new ValidationError('The media target is invalid.');
    const media = await Media.findById(moderationCase.targetId);
    if (!media) throw new NotFoundError('Media');
    media.moderationStatus = input.action === 'reject_media' ? 'rejected' : 'approved';
    await media.save();
    if (issue) {
      await addIssueEvent({
        issueId: String(issue._id),
        cityId: String(issue.cityId),
        eventType: 'moderated',
        actor: user,
        publicNote: input.action === 'reject_media' ? 'A media item was removed after moderation review.' : 'A media item was approved after moderation review.',
        internalNote: note,
        reasonCode: input.action.toUpperCase(),
        source: 'operator',
      });
    }
    await notifyUsers([String(media.uploadedBy)], {
      type: 'moderation',
      title: 'Your media was reviewed',
      body: input.action === 'reject_media' ? 'A moderator removed one of your uploaded media items.' : 'A moderator approved one of your uploaded media items.',
      cityId: String(media.cityId),
      issueId: media.issueId ? String(media.issueId) : null,
    });
  } else if (input.action === 'dismiss') {
    actionTaken = 'dismissed';
  }

  moderationCase.status = input.action === 'dismiss' ? 'dismissed' : 'resolved';
  moderationCase.actionTaken = actionTaken;
  moderationCase.moderatorId = new mongoose.Types.ObjectId(user.id) as never;
  moderationCase.moderatorNote = note;
  moderationCase.resolvedAt = now;
  await moderationCase.save();

  await recordUserAudit(user, {
    action: `moderation.${input.action}`,
    resourceType: 'ModerationCase',
    resourceId: caseId,
    cityId: String(moderationCase.cityId),
    afterSummary: { note, issueId: moderationCase.issueId ? String(moderationCase.issueId) : null },
  });

  return {
    id: String(moderationCase._id),
    status: moderationCase.status,
    actionTaken,
    resolvedAt: now.toISOString(),
  };
}

export async function moderationSummary(user: AuthUser) {
  assertModerator(user);
  const [open, inReview, resolvedToday] = await Promise.all([
    ModerationCase.countDocuments({ cityId: user.cityId, status: 'open' }),
    ModerationCase.countDocuments({ cityId: user.cityId, status: 'in_review' }),
    ModerationCase.countDocuments({
      cityId: user.cityId,
      status: { $in: ['resolved', 'dismissed'] },
      resolvedAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    }),
  ]);
  return { open, inReview, resolvedToday };
}

export function moderationCaseDto(value: unknown) {
  const record = asRecord(value);
  return {
    id: idOf(record) ?? '',
    status: String(record['status'] ?? 'open'),
    reason: String(record['reason'] ?? 'other'),
    createdAt: isoDate(record['createdAt']),
  };
}
