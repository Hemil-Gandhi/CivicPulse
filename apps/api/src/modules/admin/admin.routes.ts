import { Router } from 'express';
import { asyncHandler } from '../../common/utils/asyncHandler';
import {
  authenticate,
  requireAnyPermission,
  requirePermission,
  requireRole,
} from '../../common/middleware/auth';
import { validate } from '../../common/middleware/validate';
import {
  auditLogs,
  categories,
  cities,
  createCategory,
  createCity,
  createDepartment,
  createIntegrationRecord,
  createSlaPolicy,
  createTeam,
  createWard,
  deleteCategory,
  deleteCity,
  deleteDepartment,
  deleteSlaPolicy,
  deleteStaff,
  deleteTeam,
  deleteWard,
  departments,
  featureFlags,
  integrations,
  inviteStaff,
  moderate,
  moderation,
  moderationSummary,
  overview,
  slaPolicies,
  staff,
  teams,
  updateCategory,
  updateCity,
  updateDepartment,
  updateIntegrationRecord,
  updateSlaPolicy,
  updateStaff,
  updateTeam,
  updateWard,
  upsertFlag,
  wards,
} from './admin.controller';
import {
  adminListQuerySchema,
  auditQuerySchema,
  categorySchema,
  createCitySchema,
  departmentSchema,
  featureFlagSchema,
  idParamsSchema,
  integrationSchema,
  inviteStaffSchema,
  moderationActionSchema,
  moderationQuerySchema,
  slaPolicySchema,
  staffListQuerySchema,
  teamSchema,
  updateCategorySchema,
  updateCitySchema,
  updateDepartmentSchema,
  updateIntegrationSchema,
  updateSlaPolicySchema,
  updateStaffSchema,
  updateTeamSchema,
  updateWardSchema,
  wardSchema,
} from './admin.schemas';

export const adminRouter = Router();

adminRouter.use(authenticate);

adminRouter.get('/overview', requireRole('city_admin', 'platform_admin'), asyncHandler(overview));

adminRouter.get(
  '/cities',
  requireAnyPermission('cities:manage', 'settings:manage'),
  asyncHandler(cities),
);
adminRouter.post(
  '/cities',
  requirePermission('cities:manage'),
  validate({ body: createCitySchema }),
  asyncHandler(createCity),
);
adminRouter.patch(
  '/cities/:id',
  requireAnyPermission('cities:manage', 'settings:manage'),
  validate({ params: idParamsSchema, body: updateCitySchema }),
  asyncHandler(updateCity),
);
adminRouter.delete(
  '/cities/:id',
  requirePermission('cities:manage'),
  validate({ params: idParamsSchema }),
  asyncHandler(deleteCity),
);

adminRouter.get(
  '/wards',
  requirePermission('settings:manage'),
  validate({ query: adminListQuerySchema }),
  asyncHandler(wards),
);
adminRouter.post(
  '/wards',
  requirePermission('settings:manage'),
  validate({ body: wardSchema }),
  asyncHandler(createWard),
);
adminRouter.patch(
  '/wards/:id',
  requirePermission('settings:manage'),
  validate({ params: idParamsSchema, body: updateWardSchema }),
  asyncHandler(updateWard),
);
adminRouter.delete(
  '/wards/:id',
  requirePermission('settings:manage'),
  validate({ params: idParamsSchema }),
  asyncHandler(deleteWard),
);

adminRouter.get(
  '/departments',
  requirePermission('settings:manage'),
  validate({ query: adminListQuerySchema }),
  asyncHandler(departments),
);
adminRouter.post(
  '/departments',
  requirePermission('settings:manage'),
  validate({ body: departmentSchema }),
  asyncHandler(createDepartment),
);
adminRouter.patch(
  '/departments/:id',
  requirePermission('settings:manage'),
  validate({ params: idParamsSchema, body: updateDepartmentSchema }),
  asyncHandler(updateDepartment),
);
adminRouter.delete(
  '/departments/:id',
  requirePermission('settings:manage'),
  validate({ params: idParamsSchema }),
  asyncHandler(deleteDepartment),
);

adminRouter.get(
  '/categories',
  requirePermission('settings:manage'),
  validate({ query: adminListQuerySchema }),
  asyncHandler(categories),
);
adminRouter.post(
  '/categories',
  requirePermission('settings:manage'),
  validate({ body: categorySchema }),
  asyncHandler(createCategory),
);
adminRouter.patch(
  '/categories/:id',
  requirePermission('settings:manage'),
  validate({ params: idParamsSchema, body: updateCategorySchema }),
  asyncHandler(updateCategory),
);
adminRouter.delete(
  '/categories/:id',
  requirePermission('settings:manage'),
  validate({ params: idParamsSchema }),
  asyncHandler(deleteCategory),
);

adminRouter.get(
  '/teams',
  requirePermission('settings:manage'),
  validate({ query: adminListQuerySchema }),
  asyncHandler(teams),
);
adminRouter.post(
  '/teams',
  requirePermission('settings:manage'),
  validate({ body: teamSchema }),
  asyncHandler(createTeam),
);
adminRouter.patch(
  '/teams/:id',
  requirePermission('settings:manage'),
  validate({ params: idParamsSchema, body: updateTeamSchema }),
  asyncHandler(updateTeam),
);
adminRouter.delete(
  '/teams/:id',
  requirePermission('settings:manage'),
  validate({ params: idParamsSchema }),
  asyncHandler(deleteTeam),
);

adminRouter.get(
  '/sla-policies',
  requireAnyPermission('sla:manage', 'settings:manage'),
  validate({ query: adminListQuerySchema }),
  asyncHandler(slaPolicies),
);
adminRouter.post(
  '/sla-policies',
  requireAnyPermission('sla:manage', 'settings:manage'),
  validate({ body: slaPolicySchema }),
  asyncHandler(createSlaPolicy),
);
adminRouter.patch(
  '/sla-policies/:id',
  requireAnyPermission('sla:manage', 'settings:manage'),
  validate({ params: idParamsSchema, body: updateSlaPolicySchema }),
  asyncHandler(updateSlaPolicy),
);
adminRouter.delete(
  '/sla-policies/:id',
  requireAnyPermission('sla:manage', 'settings:manage'),
  validate({ params: idParamsSchema }),
  asyncHandler(deleteSlaPolicy),
);

adminRouter.get(
  '/staff',
  requirePermission('users:manage'),
  validate({ query: staffListQuerySchema }),
  asyncHandler(staff),
);
adminRouter.post(
  '/staff/invite',
  requirePermission('users:manage'),
  validate({ body: inviteStaffSchema }),
  asyncHandler(inviteStaff),
);
adminRouter.patch(
  '/staff/:id',
  requirePermission('users:manage'),
  validate({ params: idParamsSchema, body: updateStaffSchema }),
  asyncHandler(updateStaff),
);
adminRouter.delete(
  '/staff/:id',
  requirePermission('users:manage'),
  validate({ params: idParamsSchema }),
  asyncHandler(deleteStaff),
);

adminRouter.get(
  '/feature-flags',
  requireAnyPermission('feature_flags:manage', 'settings:manage'),
  asyncHandler(featureFlags),
);
adminRouter.put(
  '/feature-flags',
  requireAnyPermission('feature_flags:manage', 'settings:manage'),
  validate({ body: featureFlagSchema }),
  asyncHandler(upsertFlag),
);

adminRouter.get(
  '/integrations',
  requireAnyPermission('integration:manage', 'settings:manage'),
  asyncHandler(integrations),
);
adminRouter.post(
  '/integrations',
  requireAnyPermission('integration:manage', 'settings:manage'),
  validate({ body: integrationSchema }),
  asyncHandler(createIntegrationRecord),
);
adminRouter.patch(
  '/integrations/:id',
  requireAnyPermission('integration:manage', 'settings:manage'),
  validate({ params: idParamsSchema, body: updateIntegrationSchema }),
  asyncHandler(updateIntegrationRecord),
);

adminRouter.get(
  '/audit-logs',
  requireAnyPermission('audit:read', 'audit:read:department'),
  validate({ query: auditQuerySchema }),
  asyncHandler(auditLogs),
);

adminRouter.get(
  '/moderation',
  requireAnyPermission('issue:moderate', 'settings:manage'),
  validate({ query: moderationQuerySchema }),
  asyncHandler(moderation),
);
adminRouter.get(
  '/moderation/summary',
  requireAnyPermission('issue:moderate', 'settings:manage'),
  asyncHandler(moderationSummary),
);
adminRouter.patch(
  '/moderation/:id',
  requireAnyPermission('issue:moderate', 'settings:manage'),
  validate({ params: idParamsSchema, body: moderationActionSchema }),
  asyncHandler(moderate),
);
