import type { Request, Response } from 'express';
import { sendSuccess, sendCreated } from '../../common/utils/response';
import {
  acceptAssignment,
  addOperationsEvidence,
  addOperationsNote,
  assignIssue,
  declineAssignment,
  escalateIssue,
  getOperationsIssue,
  listAssignableStaff,
  listMyAssignments,
  listOperationsQueue,
  mergeIssue,
  recordDuplicateDecision,
  reopenIssue,
  requestInformation,
  startAssignment,
  updateIssueStatus,
  updatePriority,
  verifyIssueResolution,
} from './operations.service';

export async function queue(req: Request, res: Response): Promise<void> {
  const result = await listOperationsQueue(req.user!, req.query as never);
  sendSuccess(req, res, result.items, {
    meta: {
      page: result.page,
      pageSize: result.pageSize,
      total: result.total,
      counts: result.counts,
      definitions: {
        overdue: 'Cases past the configured CivicPulse demonstration target and still active.',
        dueSoon: 'Active cases whose resolution target is due within the next 24 hours.',
        unassigned: 'Active cases without an individual assignee.',
      },
    },
  });
}

export async function detail(req: Request, res: Response): Promise<void> {
  const result = await getOperationsIssue(String(req.params['id']), req.user!);
  sendSuccess(req, res, result);
}

export async function changeStatus(req: Request, res: Response): Promise<void> {
  const result = await updateIssueStatus(String(req.params['id']), req.body, req.user!);
  sendSuccess(req, res, result);
}

export async function assign(req: Request, res: Response): Promise<void> {
  const result = await assignIssue(String(req.params['id']), req.body, req.user!);
  sendSuccess(req, res, result);
}

export async function note(req: Request, res: Response): Promise<void> {
  const result = await addOperationsNote(String(req.params['id']), req.body, req.user!);
  sendCreated(req, res, result);
}

export async function evidence(req: Request, res: Response): Promise<void> {
  const result = await addOperationsEvidence(String(req.params['id']), req.body, req.user!);
  sendCreated(req, res, result);
}

export async function escalate(req: Request, res: Response): Promise<void> {
  const result = await escalateIssue(String(req.params['id']), req.body, req.user!);
  sendSuccess(req, res, result);
}

export async function merge(req: Request, res: Response): Promise<void> {
  const result = await mergeIssue(String(req.params['id']), req.body, req.user!);
  sendSuccess(req, res, result);
}

export async function duplicateDecision(req: Request, res: Response): Promise<void> {
  const result = await recordDuplicateDecision(String(req.params['id']), req.body, req.user!);
  sendSuccess(req, res, result);
}

export async function verifyResolution(req: Request, res: Response): Promise<void> {
  const result = await verifyIssueResolution(String(req.params['id']), req.body, req.user!);
  sendSuccess(req, res, result);
}

export async function reopen(req: Request, res: Response): Promise<void> {
  const result = await reopenIssue(String(req.params['id']), req.body, req.user!);
  sendSuccess(req, res, result);
}

export async function requestInfo(req: Request, res: Response): Promise<void> {
  const result = await requestInformation(String(req.params['id']), req.body, req.user!);
  sendSuccess(req, res, result);
}

export async function priority(req: Request, res: Response): Promise<void> {
  const result = await updatePriority(String(req.params['id']), req.body, req.user!);
  sendSuccess(req, res, result);
}

export async function myAssignments(req: Request, res: Response): Promise<void> {
  const result = await listMyAssignments(req.user!, req.query as never);
  sendSuccess(req, res, result.items, {
    meta: { page: result.page, pageSize: result.pageSize, total: result.total },
  });
}

export async function acceptTask(req: Request, res: Response): Promise<void> {
  const result = await acceptAssignment(String(req.params['id']), req.user!);
  sendSuccess(req, res, result);
}

export async function declineTask(req: Request, res: Response): Promise<void> {
  const result = await declineAssignment(String(req.params['id']), req.body.reason, req.user!);
  sendSuccess(req, res, result);
}

export async function startTask(req: Request, res: Response): Promise<void> {
  const result = await startAssignment(String(req.params['id']), req.user!);
  sendSuccess(req, res, result);
}

export async function staff(req: Request, res: Response): Promise<void> {
  const result = await listAssignableStaff(req.user!, req.query as never);
  sendSuccess(req, res, result, { meta: { count: result.length } });
}
