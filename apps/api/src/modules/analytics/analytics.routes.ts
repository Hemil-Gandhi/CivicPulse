import { Router } from 'express';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { authenticate, requireAnyPermission } from '../../common/middleware/auth';
import { validate } from '../../common/middleware/validate';
import { sendSuccess } from '../../common/utils/response';
import {
  analyticsByCategory,
  analyticsByWard,
  analyticsHotspots,
  analyticsOverview,
  analyticsRepeatIssues,
  analyticsSla,
  analyticsTrends,
} from './analytics.service';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid identifier.');
const querySchema = z
  .object({
    periodDays: z.coerce.number().int().min(1).max(365).default(30),
    departmentId: objectId.optional(),
    wardId: objectId.optional(),
  })
  .strict();

async function overview(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await analyticsOverview(req.user!, req.query as never));
}
async function byCategory(req: Request, res: Response): Promise<void> {
  const data = await analyticsByCategory(req.user!, req.query as never);
  sendSuccess(req, res, data, { meta: { count: data.length } });
}
async function byWard(req: Request, res: Response): Promise<void> {
  const data = await analyticsByWard(req.user!, req.query as never);
  sendSuccess(req, res, data, { meta: { count: data.length } });
}
async function sla(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await analyticsSla(req.user!, req.query as never));
}
async function hotspots(req: Request, res: Response): Promise<void> {
  const data = await analyticsHotspots(req.user!, req.query as never);
  sendSuccess(req, res, data, { meta: { count: data.length } });
}
async function repeatIssues(req: Request, res: Response): Promise<void> {
  const data = await analyticsRepeatIssues(req.user!, req.query as never);
  sendSuccess(req, res, data, { meta: { count: data.length } });
}
async function trends(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await analyticsTrends(req.user!, req.query as never));
}

export const analyticsRouter = Router();

analyticsRouter.use(authenticate);
analyticsRouter.use(requireAnyPermission('analytics:read:department', 'analytics:read:ward', 'analytics:read:city'));
analyticsRouter.use(validate({ query: querySchema }));

analyticsRouter.get('/overview', asyncHandler(overview));
analyticsRouter.get('/by-category', asyncHandler(byCategory));
analyticsRouter.get('/by-ward', asyncHandler(byWard));
analyticsRouter.get('/sla', asyncHandler(sla));
analyticsRouter.get('/hotspots', asyncHandler(hotspots));
analyticsRouter.get('/repeat-issues', asyncHandler(repeatIssues));
analyticsRouter.get('/trends', asyncHandler(trends));
