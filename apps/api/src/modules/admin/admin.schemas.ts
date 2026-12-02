import { z } from 'zod';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid identifier.');
const coordinate = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
export const polygonSchema = z
  .object({
    type: z.literal('Polygon'),
    coordinates: z.array(z.array(coordinate).min(4, 'A polygon ring needs at least four points.')).min(1),
  })
  .strict();

const languageSchema = z.enum(['en', 'gu', 'hi']);
const citySettingsSchema = z
  .object({
    privacyRadiusMeters: z.number().int().min(50).max(2000).optional(),
    publicSuppressionThreshold: z.number().int().min(1).max(100).optional(),
    verificationWindowDays: z.number().int().min(1).max(90).optional(),
    allowClosedUnverified: z.boolean().optional(),
    mapDefaultZoom: z.number().min(6).max(19).optional(),
    mapCenter: coordinate.optional(),
    slaDemoLabel: z.string().max(300).optional(),
    supportEmail: z.string().email().max(254).optional(),
    grievanceContact: z.string().email().max(254).optional(),
    allowAnonymousReports: z.boolean().optional(),
  })
  .strict();

export const createCitySchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/i),
    state: z.string().trim().min(2).max(120),
    country: z.string().trim().min(2).max(120).default('India'),
    timezone: z.string().trim().min(3).max(80).default('Asia/Kolkata'),
    defaultLanguage: languageSchema.default('en'),
    supportedLanguages: z.array(languageSchema).min(1).default(['en', 'gu', 'hi']),
    boundary: polygonSchema,
    center: coordinate,
    settings: citySettingsSchema.optional(),
    isActive: z.boolean().default(true),
    isDemo: z.boolean().default(true),
  })
  .strict();

export const updateCitySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    state: z.string().trim().min(2).max(120).optional(),
    country: z.string().trim().min(2).max(120).optional(),
    timezone: z.string().trim().min(3).max(80).optional(),
    defaultLanguage: languageSchema.optional(),
    supportedLanguages: z.array(languageSchema).min(1).optional(),
    boundary: polygonSchema.optional(),
    center: coordinate.optional(),
    settings: citySettingsSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const wardSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    code: z.string().trim().min(1).max(20),
    zone: z.string().trim().max(80).optional(),
    boundary: polygonSchema,
    departmentIds: z.array(objectId).max(50).default([]),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updateWardSchema = wardSchema.partial().strict();

export const departmentSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    code: z.string().trim().min(1).max(20),
    categoryIds: z.array(objectId).max(200).default([]),
    wardIds: z.array(objectId).max(300).default([]),
    contactConfig: z
      .object({
        email: z.string().email().max(254).optional(),
        phone: z.string().trim().max(20).optional(),
        notes: z.string().trim().max(1000).optional(),
      })
      .strict()
      .optional(),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updateDepartmentSchema = departmentSchema.partial().strict();

export const categorySchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    nameGu: z.string().trim().max(160).nullable().optional(),
    nameHi: z.string().trim().max(160).nullable().optional(),
    slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/i),
    description: z.string().trim().max(500).nullable().optional(),
    icon: z.string().trim().max(40).default('pin'),
    color: z.string().trim().regex(/^#[0-9a-f]{6}$/i, 'Use a six-digit hex colour.').default('#0F766E'),
    parentId: objectId.nullable().optional(),
    departmentId: objectId.nullable().optional(),
    requiredMedia: z.boolean().default(true),
    defaultSlaPolicyId: objectId.nullable().optional(),
    sortOrder: z.number().int().min(0).max(10_000).default(0),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updateCategorySchema = categorySchema.partial().strict();

export const teamSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    departmentId: objectId,
    wardIds: z.array(objectId).max(300).default([]),
    memberIds: z.array(objectId).max(300).default([]),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updateTeamSchema = teamSchema.partial().strict();

const escalationRuleSchema = z
  .object({
    afterMinutes: z.number().int().min(1).max(525_600),
    toRole: z.enum(['supervisor', 'city_admin']).default('supervisor'),
    notifyRoles: z.array(z.enum(['supervisor', 'city_admin'])).default(['supervisor']),
  })
  .strict();

export const slaPolicySchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    categoryId: objectId.nullable().optional(),
    priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
    acknowledgementMinutes: z.number().int().min(1).max(525_600),
    resolutionMinutes: z.number().int().min(1).max(525_600),
    workingCalendar: z
      .object({
        days: z.array(z.number().int().min(0).max(6)).min(1),
        startMinute: z.number().int().min(0).max(1439),
        endMinute: z.number().int().min(1).max(1440),
        timezone: z.string().trim().min(3).max(80).default('Asia/Kolkata'),
      })
      .strict()
      .optional(),
    pauseRules: z.array(z.string().max(80)).max(20).default([]),
    escalationRules: z.array(escalationRuleSchema).max(10).default([]),
    effectiveFrom: z.coerce.date().optional(),
    effectiveTo: z.coerce.date().nullable().optional(),
    isActive: z.boolean().default(true),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.resolutionMinutes <= value.acknowledgementMinutes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['resolutionMinutes'],
        message: 'Resolution target must be longer than the acknowledgement target.',
      });
    }
    if (value.workingCalendar && value.workingCalendar.endMinute <= value.workingCalendar.startMinute) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['workingCalendar', 'endMinute'],
        message: 'The working day must end after it starts.',
      });
    }
  });

export const updateSlaPolicySchema = slaPolicySchema.innerType().partial().strict();

export const inviteStaffSchema = z
  .object({
    displayName: z.string().trim().min(2).max(80),
    email: z.string().trim().toLowerCase().email().max(254),
    role: z.enum(['field_worker', 'department_operator', 'supervisor', 'city_admin']),
    departmentIds: z.array(objectId).max(50).default([]),
    wardIds: z.array(objectId).max(100).default([]),
    preferredLanguage: languageSchema.default('en'),
  })
  .strict();

export const updateStaffSchema = z
  .object({
    displayName: z.string().trim().min(2).max(80).optional(),
    roles: z.array(z.enum(['citizen', 'community_contributor', 'field_worker', 'department_operator', 'supervisor', 'city_admin', 'platform_admin'])).min(1).optional(),
    departmentIds: z.array(objectId).max(50).optional(),
    wardIds: z.array(objectId).max(100).optional(),
    preferredLanguage: languageSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const featureFlagSchema = z
  .object({
    key: z.string().trim().min(2).max(80).regex(/^[a-z0-9_.-]+$/i),
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().max(500).optional(),
    enabled: z.boolean().default(false),
    isPublic: z.boolean().default(false),
  })
  .strict();

export const integrationSchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    type: z.enum([
      'municipal_grievance',
      'ward_boundary',
      'weather',
      'geocoding',
      'email',
      'sms',
      'push',
      'identity',
      'object_storage',
    ]),
    config: z.record(z.unknown()).default({}),
    approvedByAuthority: z.boolean().default(false),
    isActive: z.boolean().default(false),
  })
  .strict();

export const updateIntegrationSchema = integrationSchema.partial().strict();

export const auditQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    action: z.string().trim().max(120).optional(),
    resourceType: z.string().trim().max(80).optional(),
    resourceId: z.string().trim().max(120).optional(),
    actorId: objectId.optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  })
  .strict();

export const moderationQuerySchema = z
  .object({
    status: z.enum(['open', 'in_review', 'resolved', 'dismissed', 'all']).default('open'),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

export const moderationActionSchema = z
  .object({
    action: z.enum([
      'dismiss',
      'hide_issue',
      'restrict_issue',
      'restore_issue',
      'hide_observation',
      'restore_observation',
      'reject_media',
      'approve_media',
      'resolve',
    ]),
    note: z.string().trim().min(5, 'Record a moderation note.').max(2000),
  })
  .strict();

export const adminListQuerySchema = z
  .object({
    includeInactive: z.enum(['true', 'false']).optional().transform((value) => value === 'true'),
  })
  .strict();

export const staffListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    q: z.string().trim().max(80).optional(),
    role: z.enum(['field_worker', 'department_operator', 'supervisor', 'city_admin', 'platform_admin']).optional(),
    includeInactive: z.enum(['true', 'false']).optional().transform((value) => value === 'true'),
  })
  .strict();

export const idParamsSchema = z.object({ id: objectId }).strict();
