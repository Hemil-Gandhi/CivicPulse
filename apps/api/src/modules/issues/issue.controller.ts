import type { Request, Response } from 'express';
import { sendSuccess, sendCreated } from '../../common/utils/response';
import { ValidationError, ConflictError } from '../../common/errors/AppError';
import { hmac, sha256 } from '../../common/utils/crypto';
import { IdempotencyRecord } from '../../models';
import {
  addObservationToIssue,
  challengeResolution,
  createIssueReport,
  findDuplicateCandidates,
  followIssue,
  getIssueDetail,
  getMapIssues,
  getMyFollowing,
  getMyIssues,
  getNearbyIssues,
  listPublicIssues,
  reportIssueContent,
  submitAppeal,
  unfollowIssue,
  updateIssueReport,
} from './issue.service';

async function createWithIdempotency(req: Request, res: Response): Promise<void> {
  const rawKey = req.header('idempotency-key');
  if (!rawKey || rawKey.length < 8 || rawKey.length > 128) {
    throw new ValidationError('A valid Idempotency-Key header is required for report submission.');
  }
  const key = hmac(`idempotency:${req.user!.id}:${rawKey}`).slice(0, 64);
  const requestHash = sha256(JSON.stringify(req.body));
  const existing = await IdempotencyRecord.findOne({ key });

  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw new ConflictError('This idempotency key was already used with different report details.', 'IDEMPOTENCY_MISMATCH');
    }
    if (existing.status === 'processing') {
      throw new ConflictError('This report is already being submitted. Please wait and retry.', 'REQUEST_IN_PROGRESS');
    }
    if (existing.status === 'completed') {
      res.setHeader('Idempotent-Replayed', 'true');
      sendSuccess(req, res, existing.responseBody, { status: 201, meta: { replayed: true } });
      return;
    }
  }

  try {
    await IdempotencyRecord.create({
      key,
      userId: req.user!.id,
      endpoint: 'POST /issues',
      requestHash,
      status: 'processing',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && (error as { code?: number }).code === 11000) {
      throw new ConflictError('This report is already being submitted. Please wait and retry.', 'REQUEST_IN_PROGRESS');
    }
    throw error;
  }

  try {
    const data = await createIssueReport(req.body, req.user!, { source: 'web' });
    await IdempotencyRecord.updateOne(
      { key },
      { $set: { status: 'completed', responseStatus: 201, responseBody: data } },
    );
    sendCreated(req, res, data);
  } catch (error) {
    await IdempotencyRecord.deleteOne({ key }).catch(() => undefined);
    throw error;
  }
}

export async function createIssue(req: Request, res: Response): Promise<void> {
  await createWithIdempotency(req, res);
}

export async function listIssues(req: Request, res: Response): Promise<void> {
  const result = await listPublicIssues(req.query as never, req.user);
  const { definitions, ...paginated } = result;
  sendSuccess(req, res, paginated, {
    meta: {
      page: paginated.page,
      pageSize: paginated.pageSize,
      total: paginated.total,
      nextCursor: paginated.nextCursor ?? null,
      definitions,
    },
  });
}

export async function nearbyIssues(req: Request, res: Response): Promise<void> {
  const items = await getNearbyIssues(req.query as never, req.user);
  sendSuccess(req, res, items, { meta: { count: items.length } });
}

export async function mapIssues(req: Request, res: Response): Promise<void> {
  const result = await getMapIssues(req.query as never, req.user);
  sendSuccess(req, res, result, { meta: { count: result.features.length, coverageNote: result.coverageNote } });
}

export async function duplicates(req: Request, res: Response): Promise<void> {
  const items = await findDuplicateCandidates(req.query as never, req.user);
  sendSuccess(req, res, items, { meta: { count: items.length } });
}

export async function issueDetail(req: Request, res: Response): Promise<void> {
  const detail = await getIssueDetail(String(req.params['id']), req.user, { staffAccess: false, includeInternal: false });
  sendSuccess(req, res, detail);
}

export async function updateIssue(req: Request, res: Response): Promise<void> {
  const detail = await updateIssueReport(String(req.params['id']), req.body, req.user!);
  sendSuccess(req, res, detail);
}

export async function follow(req: Request, res: Response): Promise<void> {
  const result = await followIssue(String(req.params['id']), req.user!);
  sendSuccess(req, res, result);
}

export async function unfollow(req: Request, res: Response): Promise<void> {
  const result = await unfollowIssue(String(req.params['id']), req.user!);
  sendSuccess(req, res, result);
}

export async function addObservation(req: Request, res: Response): Promise<void> {
  const detail = await addObservationToIssue(String(req.params['id']), req.body, req.user!);
  sendCreated(req, res, detail);
}

export async function challenge(req: Request, res: Response): Promise<void> {
  const detail = await challengeResolution(
    String(req.params['id']),
    { reason: req.body.reason, mediaIds: req.body.mediaIds },
    req.user!,
  );
  sendSuccess(req, res, detail);
}

export async function reportContent(req: Request, res: Response): Promise<void> {
  const result = await reportIssueContent(String(req.params['id']), req.body, req.user!);
  sendCreated(req, res, result);
}

export async function appeal(req: Request, res: Response): Promise<void> {
  const result = await submitAppeal(String(req.params['id']), req.body.reason, req.user!);
  sendSuccess(req, res, result);
}

export async function myIssues(req: Request, res: Response): Promise<void> {
  const result = await getMyIssues(req.user!, req.query as never);
  sendSuccess(req, res, result, { meta: { page: result.page, pageSize: result.pageSize, total: result.total } });
}

export async function myFollowing(req: Request, res: Response): Promise<void> {
  const result = await getMyFollowing(req.user!, req.query as never);
  sendSuccess(req, res, result, { meta: { page: result.page, pageSize: result.pageSize, total: result.total } });
}
