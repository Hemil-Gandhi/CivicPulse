import type { Request, Response } from 'express';
import { sendSuccess, sendCreated } from '../../common/utils/response';
import {
  adminModeration,
  adminModerationAction,
  adminModerationSummary,
  adminOverview,
  createAdminCategory,
  createAdminCity,
  createAdminDepartment,
  createAdminSlaPolicy,
  createAdminTeam,
  createAdminWard,
  createIntegration,
  deactivateAdminCategory,
  deactivateAdminCity,
  deactivateAdminDepartment,
  deactivateAdminSlaPolicy,
  deactivateAdminStaff,
  deactivateAdminTeam,
  deactivateAdminWard,
  inviteAdminStaff,
  listAdminCategories,
  listAdminCities,
  listAdminDepartments,
  listAdminSlaPolicies,
  listAdminStaff,
  listAdminTeams,
  listAdminWards,
  listAuditLogs,
  listFeatureFlags,
  listIntegrations,
  updateAdminCategory,
  updateAdminCity,
  updateAdminDepartment,
  updateAdminSlaPolicy,
  updateAdminStaff,
  updateAdminTeam,
  updateAdminWard,
  updateIntegration,
  upsertFeatureFlag,
} from './admin.service';

function body(req: Request): Record<string, any> {
  return req.body as Record<string, any>;
}

function id(req: Request): string {
  return String(req.params['id']);
}

export async function overview(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await adminOverview(req.user!));
}

export async function cities(req: Request, res: Response): Promise<void> {
  const data = await listAdminCities(req.user!);
  sendSuccess(req, res, data, { meta: { count: data.length } });
}

export async function createCity(req: Request, res: Response): Promise<void> {
  sendCreated(req, res, await createAdminCity(req.user!, body(req)));
}

export async function updateCity(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await updateAdminCity(req.user!, id(req), body(req)));
}

export async function deleteCity(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await deactivateAdminCity(req.user!, id(req)));
}

export async function wards(req: Request, res: Response): Promise<void> {
  const includeInactive = Boolean((req.query as { includeInactive?: boolean }).includeInactive);
  const data = await listAdminWards(req.user!, includeInactive);
  sendSuccess(req, res, data, { meta: { count: data.length } });
}

export async function createWard(req: Request, res: Response): Promise<void> {
  sendCreated(req, res, await createAdminWard(req.user!, body(req)));
}

export async function updateWard(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await updateAdminWard(req.user!, id(req), body(req)));
}

export async function deleteWard(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await deactivateAdminWard(req.user!, id(req)));
}

export async function departments(req: Request, res: Response): Promise<void> {
  const includeInactive = Boolean((req.query as { includeInactive?: boolean }).includeInactive);
  const data = await listAdminDepartments(req.user!, includeInactive);
  sendSuccess(req, res, data, { meta: { count: data.length } });
}

export async function createDepartment(req: Request, res: Response): Promise<void> {
  sendCreated(req, res, await createAdminDepartment(req.user!, body(req)));
}

export async function updateDepartment(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await updateAdminDepartment(req.user!, id(req), body(req)));
}

export async function deleteDepartment(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await deactivateAdminDepartment(req.user!, id(req)));
}

export async function categories(req: Request, res: Response): Promise<void> {
  const includeInactive = Boolean((req.query as { includeInactive?: boolean }).includeInactive);
  const data = await listAdminCategories(req.user!, includeInactive);
  sendSuccess(req, res, data, { meta: { count: data.length } });
}

export async function createCategory(req: Request, res: Response): Promise<void> {
  sendCreated(req, res, await createAdminCategory(req.user!, body(req)));
}

export async function updateCategory(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await updateAdminCategory(req.user!, id(req), body(req)));
}

export async function deleteCategory(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await deactivateAdminCategory(req.user!, id(req)));
}

export async function teams(req: Request, res: Response): Promise<void> {
  const includeInactive = Boolean((req.query as { includeInactive?: boolean }).includeInactive);
  const data = await listAdminTeams(req.user!, includeInactive);
  sendSuccess(req, res, data, { meta: { count: data.length } });
}

export async function createTeam(req: Request, res: Response): Promise<void> {
  sendCreated(req, res, await createAdminTeam(req.user!, body(req)));
}

export async function updateTeam(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await updateAdminTeam(req.user!, id(req), body(req)));
}

export async function deleteTeam(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await deactivateAdminTeam(req.user!, id(req)));
}

export async function slaPolicies(req: Request, res: Response): Promise<void> {
  const includeInactive = Boolean((req.query as { includeInactive?: boolean }).includeInactive);
  const data = await listAdminSlaPolicies(req.user!, includeInactive);
  sendSuccess(req, res, data, { meta: { count: data.length } });
}

export async function createSlaPolicy(req: Request, res: Response): Promise<void> {
  sendCreated(req, res, await createAdminSlaPolicy(req.user!, body(req)));
}

export async function updateSlaPolicy(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await updateAdminSlaPolicy(req.user!, id(req), body(req)));
}

export async function deleteSlaPolicy(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await deactivateAdminSlaPolicy(req.user!, id(req)));
}

export async function staff(req: Request, res: Response): Promise<void> {
  const result = await listAdminStaff(req.user!, req.query as never);
  sendSuccess(req, res, result.items, {
    meta: { page: result.page, pageSize: result.pageSize, total: result.total },
  });
}

export async function inviteStaff(req: Request, res: Response): Promise<void> {
  sendCreated(req, res, await inviteAdminStaff(req.user!, body(req)));
}

export async function updateStaff(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await updateAdminStaff(req.user!, id(req), body(req)));
}

export async function deleteStaff(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await deactivateAdminStaff(req.user!, id(req)));
}

export async function featureFlags(req: Request, res: Response): Promise<void> {
  const data = await listFeatureFlags(req.user!);
  sendSuccess(req, res, data, { meta: { count: data.length } });
}

export async function upsertFlag(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await upsertFeatureFlag(req.user!, body(req)));
}

export async function integrations(req: Request, res: Response): Promise<void> {
  const data = await listIntegrations(req.user!);
  sendSuccess(req, res, data, { meta: { count: data.length } });
}

export async function createIntegrationRecord(req: Request, res: Response): Promise<void> {
  sendCreated(req, res, await createIntegration(req.user!, body(req)));
}

export async function updateIntegrationRecord(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await updateIntegration(req.user!, id(req), body(req)));
}

export async function auditLogs(req: Request, res: Response): Promise<void> {
  const result = await listAuditLogs(req.user!, req.query as never);
  sendSuccess(req, res, result.items, {
    meta: { page: result.page, pageSize: result.pageSize, total: result.total },
  });
}

export async function moderation(req: Request, res: Response): Promise<void> {
  const result = await adminModeration(req.user!, req.query as never);
  sendSuccess(req, res, result.items, {
    meta: {
      page: result.page,
      pageSize: result.pageSize,
      total: result.total,
      openCount: result.openCount,
    },
  });
}

export async function moderationSummary(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await adminModerationSummary(req.user!));
}

export async function moderate(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await adminModerationAction(req.user!, id(req), body(req) as never));
}
