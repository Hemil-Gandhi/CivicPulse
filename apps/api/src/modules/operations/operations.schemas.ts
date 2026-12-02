import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid identifier.');

export const issueStatusSchema = z.enum([
  'submitted',
  'under_review',
  'acknowledged',
  'assigned',
  'in_progress',
  'awaiting_information',
  'resolved_pending_verification',
  'resolved_verified',
  'reopened',
  'rejected',
  'closed',
  'closed_unverified',
  'merged',
]);

export const operationsQueueQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    status: z.string().max(400).optional(),
    departmentId: objectIdSchema.optional(),
    wardId: objectIdSchema.optional(),
    categoryId: objectIdSchema.optional(),
    assigneeId: objectIdSchema.optional(),
    priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
    overdue: z.enum(['true', 'false']).optional().transform((value) => value === 'true'),
    unassigned: z.enum(['true', 'false']).optional().transform((value) => value === 'true'),
    awaitingVerification: z.enum(['true', 'false']).optional().transform((value) => value === 'true'),
    q: z.string().trim().max(120).optional(),
    dateFrom: z.coerce.date().optional(),
    dateTo: z.coerce.date().optional(),
    sort: z.enum(['oldest', 'newest', 'priority', 'sla', 'updated']).default('sla'),
  })
  .strict();

export const assignmentListQuerySchema = z
  .object({
    status: z.enum(['pending', 'accepted', 'in_progress', 'completed', 'declined', 'cancelled', 'all']).default('pending'),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

export const statusUpdateSchema = z
  .object({
    to: issueStatusSchema,
    reason: z.string().trim().max(2000).optional(),
    publicNote: z.string().trim().max(2000).optional(),
    internalNote: z.string().trim().max(4000).optional(),
    evidenceIds: z.array(objectIdSchema).max(6).default([]),
    version: z.number().int().min(0).optional(),
    completionSummary: z.string().trim().max(2000).optional(),
  })
  .strict();

export const assignIssueSchema = z
  .object({
    departmentId: objectIdSchema,
    teamId: objectIdSchema.optional(),
    assigneeId: objectIdSchema.optional(),
    note: z.string().trim().max(1000).optional(),
    priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const addNoteSchema = z
  .object({
    publicNote: z.string().trim().max(2000).optional(),
    internalNote: z.string().trim().max(4000).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!value.publicNote && !value.internalNote) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['internalNote'], message: 'Add a public update or an internal note.' });
    }
  });

export const addEvidenceSchema = z
  .object({
    mediaIds: z.array(objectIdSchema).min(1, 'Choose at least one file.').max(6),
    note: z.string().trim().max(2000).optional(),
    isPublic: z.boolean().default(true),
  })
  .strict();

export const escalateSchema = z
  .object({
    reason: z.string().trim().min(5, 'Explain why this case is being escalated.').max(2000),
    toRole: z.enum(['supervisor', 'city_admin']).default('supervisor'),
    internalNote: z.string().trim().max(4000).optional(),
  })
  .strict();

export const mergeIssueSchema = z
  .object({
    targetIssueId: objectIdSchema,
    reason: z.string().trim().min(10, 'Explain why these reports are duplicates.').max(500),
  })
  .strict();

export const duplicateDecisionSchema = z
  .object({
    candidateIssueId: objectIdSchema,
    decision: z.enum(['linked', 'separate']),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();

export const verifyResolutionSchema = z
  .object({
    note: z.string().trim().min(5, 'Add a verification note.').max(2000),
    evidenceIds: z.array(objectIdSchema).max(6).default([]),
  })
  .strict();

export const reopenSchema = z
  .object({
    reason: z.string().trim().min(10, 'Explain why the case is being reopened.').max(2000),
    mediaIds: z.array(objectIdSchema).max(6).default([]),
  })
  .strict();

export const requestInformationSchema = z
  .object({
    reason: z.string().trim().min(5, 'Tell the resident what information is needed.').max(2000),
    internalNote: z.string().trim().max(4000).optional(),
  })
  .strict();

export const prioritySchema = z
  .object({
    priority: z.enum(['low', 'normal', 'high', 'urgent']),
    reason: z.string().trim().min(5, 'Explain the priority change.').max(500),
  })
  .strict();

export const assignableStaffQuerySchema = z
  .object({
    departmentId: objectIdSchema.optional(),
    wardId: objectIdSchema.optional(),
    q: z.string().trim().max(80).optional(),
  })
  .strict();

export const assignmentParamsSchema = z.object({ id: objectIdSchema }).strict();

export type OperationsQueueQuery = z.infer<typeof operationsQueueQuerySchema>;
export type StatusUpdateInput = z.infer<typeof statusUpdateSchema>;
export type AssignIssueInput = z.infer<typeof assignIssueSchema>;
