import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid identifier.');

export const coordinatesSchema = z.tuple([
  z.number().min(-180).max(180),
  z.number().min(-90).max(90),
]);

const mediaIdsSchema = z.array(objectIdSchema).max(5).default([]);

export const createIssueSchema = z
  .object({
    categoryId: objectIdSchema,
    title: z.string().trim().min(5).max(160).optional(),
    description: z.string().trim().min(10, 'Describe the issue in at least 10 characters.').max(5000),
    location: z
      .object({
        coordinates: coordinatesSchema,
        source: z.enum(['gps', 'map_pin', 'manual']),
      })
      .strict(),
    landmark: z.string().trim().max(200).optional(),
    crossStreet: z.string().trim().max(200).optional(),
    accessibilityImpact: z.boolean().default(false),
    isRecurring: z.boolean().default(false),
    anonymousDisplay: z.boolean().default(false),
    mediaIds: mediaIdsSchema,
    consentVersion: z.string().trim().min(1).max(40),
    clientSubmittedAt: z.coerce.date().optional(),
    linkToIssueId: objectIdSchema.optional(),
    duplicateOf: objectIdSchema.optional(),
    duplicateDecision: z.enum(['linked', 'separate', 'pending']).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.duplicateDecision === 'linked' && !value.linkToIssueId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['linkToIssueId'],
        message: 'Choose the existing issue to link this evidence to.',
      });
    }
  });

export const issueIdParamsSchema = z.object({ id: objectIdSchema }).strict();

export const updateIssueSchema = z
  .object({
    title: z.string().trim().min(5).max(160).optional(),
    description: z.string().trim().min(10).max(5000).optional(),
    categoryId: objectIdSchema.optional(),
    landmark: z.string().trim().max(200).nullable().optional(),
    crossStreet: z.string().trim().max(200).nullable().optional(),
    accessibilityImpact: z.boolean().optional(),
    isRecurring: z.boolean().optional(),
    version: z.number().int().min(0),
  })
  .strict();

export const listIssuesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    cursor: z.string().max(300).optional(),
    categoryId: objectIdSchema.optional(),
    wardId: objectIdSchema.optional(),
    status: z.string().max(300).optional(),
    priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
    q: z.string().trim().max(100).optional(),
    dateFrom: z.coerce.date().optional(),
    dateTo: z.coerce.date().optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radius: z.coerce.number().int().min(50).max(10_000).default(1000),
    sort: z.enum(['recent', 'oldest', 'confirmations', 'nearest']).default('recent'),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.sort === 'nearest' && (value.lat === undefined || value.lng === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lat'],
        message: 'Provide lat and lng for a nearest-first search.',
      });
    }
    if ((value.lat === undefined) !== (value.lng === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lng'],
        message: 'Provide both lat and lng together.',
      });
    }
  });

export const nearbyQuerySchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    radius: z.coerce.number().int().min(50).max(10_000).default(1000),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    includeResolved: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => value === 'true'),
  })
  .strict();

export const mapQuerySchema = z
  .object({
    bbox: z.string().min(7).max(100),
    categoryId: objectIdSchema.optional(),
    status: z.string().max(300).optional(),
    limit: z.coerce.number().int().min(1).max(500).default(300),
  })
  .strict();

export const duplicateQuerySchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    categoryId: objectIdSchema,
    description: z.string().trim().max(1000).optional(),
    radius: z.coerce.number().int().min(30).max(500).default(200),
  })
  .strict();

export const observationSchema = z
  .object({
    type: z.enum(['confirm', 'still_present', 'additional_context', 'resolution_confirm', 'resolution_challenge']),
    description: z.string().trim().max(2000).optional(),
    mediaIds: mediaIdsSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.type === 'additional_context' && !value.description && value.mediaIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['description'],
        message: 'Add a note or a photo to provide additional context.',
      });
    }
    if (value.type === 'resolution_challenge' && !value.description) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['description'],
        message: 'Explain why the resolution is being challenged.',
      });
    }
  });

export const challengeResolutionSchema = z
  .object({
    reason: z.string().trim().min(10, 'Explain why the resolution is being challenged.').max(2000),
    mediaIds: mediaIdsSchema,
  })
  .strict();

export const reportContentSchema = z
  .object({
    targetType: z.enum(['issue', 'observation', 'media', 'comment']).default('issue'),
    targetId: objectIdSchema.optional(),
    reason: z.enum(['spam', 'duplicate', 'personal_information', 'abusive_content', 'irrelevant', 'misinformation', 'other']),
    details: z.string().trim().max(2000).optional(),
  })
  .strict();

export const appealSchema = z
  .object({
    reason: z.string().trim().min(10, 'Explain why this decision should be reviewed.').max(2000),
  })
  .strict();

export const myIssuesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    status: z.string().max(300).optional(),
  })
  .strict();

export type CreateIssueInput = z.infer<typeof createIssueSchema>;
export type UpdateIssueInput = z.infer<typeof updateIssueSchema>;
export type ListIssuesQuery = z.infer<typeof listIssuesQuerySchema>;
export type ObservationInput = z.infer<typeof observationSchema>;
