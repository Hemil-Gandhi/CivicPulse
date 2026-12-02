import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { authenticate, requireAnyPermission, requirePermission, requireRole } from '../../common/middleware/auth';
import { validate } from '../../common/middleware/validate';
import { observationLimiter, uploadLimiter } from '../../common/middleware/rateLimit';
import {
  acceptTask,
  assign,
  changeStatus,
  declineTask,
  detail,
  duplicateDecision,
  escalate,
  evidence,
  merge,
  myAssignments,
  note,
  priority,
  queue,
  reopen,
  requestInfo,
  staff,
  startTask,
  verifyResolution,
} from './operations.controller';
import {
  addEvidenceSchema,
  addNoteSchema,
  assignableStaffQuerySchema,
  assignmentListQuerySchema,
  assignmentParamsSchema,
  assignIssueSchema,
  duplicateDecisionSchema,
  escalateSchema,
  issueStatusSchema,
  mergeIssueSchema,
  operationsQueueQuerySchema,
  prioritySchema,
  reopenSchema,
  requestInformationSchema,
  statusUpdateSchema,
  verifyResolutionSchema,
} from './operations.schemas';

const issueParamsSchema = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid identifier.') }).strict();
const declineSchema = z.object({ reason: z.string().trim().min(5, 'Explain why you are declining.').max(1000) }).strict();

export const operationsRouter = Router();

operationsRouter.use(authenticate);

operationsRouter.get(
  '/issues',
  requireAnyPermission('issue:read:department', 'issue:read:city', 'issue:read:assigned'),
  validate({ query: operationsQueueQuerySchema }),
  asyncHandler(queue),
);
operationsRouter.get(
  '/issues/:id',
  requireAnyPermission('issue:read:department', 'issue:read:city', 'issue:read:assigned'),
  validate({ params: issueParamsSchema }),
  asyncHandler(detail),
);
operationsRouter.patch(
  '/issues/:id/status',
  requirePermission('issue:update_status'),
  validate({ params: issueParamsSchema, body: statusUpdateSchema }),
  asyncHandler(changeStatus),
);
operationsRouter.post(
  '/issues/:id/assign',
  requirePermission('issue:assign'),
  validate({ params: issueParamsSchema, body: assignIssueSchema }),
  asyncHandler(assign),
);
operationsRouter.post(
  '/issues/:id/notes',
  requireAnyPermission('note:internal', 'note:internal:assigned'),
  validate({ params: issueParamsSchema, body: addNoteSchema }),
  asyncHandler(note),
);
operationsRouter.post(
  '/issues/:id/evidence',
  requirePermission('evidence:upload'),
  uploadLimiter,
  validate({ params: issueParamsSchema, body: addEvidenceSchema }),
  asyncHandler(evidence),
);
operationsRouter.post(
  '/issues/:id/escalate',
  requireRole('department_operator', 'supervisor', 'city_admin'),
  validate({ params: issueParamsSchema, body: escalateSchema }),
  asyncHandler(escalate),
);
operationsRouter.post(
  '/issues/:id/merge',
  requirePermission('issue:merge'),
  validate({ params: issueParamsSchema, body: mergeIssueSchema }),
  asyncHandler(merge),
);
operationsRouter.post(
  '/issues/:id/duplicate-decision',
  requirePermission('issue:merge'),
  validate({ params: issueParamsSchema, body: duplicateDecisionSchema }),
  asyncHandler(duplicateDecision),
);
operationsRouter.post(
  '/issues/:id/verify-resolution',
  requirePermission('issue:verify_resolution'),
  validate({ params: issueParamsSchema, body: verifyResolutionSchema }),
  asyncHandler(verifyResolution),
);
operationsRouter.post(
  '/issues/:id/reopen',
  requirePermission('issue:reopen'),
  observationLimiter,
  validate({ params: issueParamsSchema, body: reopenSchema }),
  asyncHandler(reopen),
);
operationsRouter.post(
  '/issues/:id/request-information',
  requirePermission('issue:update_status'),
  validate({ params: issueParamsSchema, body: requestInformationSchema }),
  asyncHandler(requestInfo),
);
operationsRouter.patch(
  '/issues/:id/priority',
  requirePermission('issue:classify'),
  validate({ params: issueParamsSchema, body: prioritySchema }),
  asyncHandler(priority),
);

operationsRouter.get(
  '/my-assignments',
  requireAnyPermission('issue:read:assigned', 'issue:read:department', 'issue:read:city'),
  validate({ query: assignmentListQuerySchema }),
  asyncHandler(myAssignments),
);
operationsRouter.post(
  '/assignments/:id/accept',
  requireAnyPermission('issue:read:assigned', 'issue:read:department', 'issue:read:city'),
  validate({ params: assignmentParamsSchema }),
  asyncHandler(acceptTask),
);
operationsRouter.post(
  '/assignments/:id/decline',
  requireAnyPermission('issue:read:assigned', 'issue:read:department', 'issue:read:city'),
  validate({ params: assignmentParamsSchema, body: declineSchema }),
  asyncHandler(declineTask),
);
operationsRouter.post(
  '/assignments/:id/start',
  requireAnyPermission('issue:read:assigned', 'issue:read:department', 'issue:read:city'),
  validate({ params: assignmentParamsSchema }),
  asyncHandler(startTask),
);

operationsRouter.get(
  '/staff',
  requireAnyPermission('issue:assign', 'issue:read:department', 'issue:read:city'),
  validate({ query: assignableStaffQuerySchema }),
  asyncHandler(staff),
);

export { issueStatusSchema };
