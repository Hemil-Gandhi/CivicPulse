import { Router } from 'express';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { validate } from '../../common/middleware/validate';
import { sendSuccess } from '../../common/utils/response';
import {
  getPublicCity,
  getPublicCitySummary,
  getPublicWardSummary,
  listPublicCategories,
  listPublicCities,
  listPublicWards,
} from './public.service';

const slugSchema = z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/i, 'Invalid city slug.');
const cityParamsSchema = z.object({ slug: slugSchema }).strict();
const wardParamsSchema = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid identifier.') }).strict();
const cityQuerySchema = z.object({ citySlug: slugSchema.optional() }).strict();

async function cities(req: Request, res: Response): Promise<void> {
  const data = await listPublicCities();
  sendSuccess(req, res, data, { meta: { count: data.length } });
}

async function city(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await getPublicCity(String(req.params['slug'])));
}

async function citySummary(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await getPublicCitySummary(String(req.params['slug'])));
}

async function categories(req: Request, res: Response): Promise<void> {
  const data = await listPublicCategories((req.query as { citySlug?: string }).citySlug);
  sendSuccess(req, res, data, { meta: { count: data.length } });
}

async function wards(req: Request, res: Response): Promise<void> {
  const data = await listPublicWards((req.query as { citySlug?: string }).citySlug);
  sendSuccess(req, res, data, {
    meta: {
      count: data.length,
      note: 'Ward boundaries and counts in demo deployments are synthetic and privacy-suppressed.',
    },
  });
}

async function wardSummary(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await getPublicWardSummary(String(req.params['id'])));
}

export const publicRouter = Router();

publicRouter.get('/cities', asyncHandler(cities));
publicRouter.get('/cities/:slug', validate({ params: cityParamsSchema }), asyncHandler(city));
publicRouter.get('/cities/:slug/summary', validate({ params: cityParamsSchema }), asyncHandler(citySummary));
publicRouter.get('/categories', validate({ query: cityQuerySchema }), asyncHandler(categories));
publicRouter.get('/wards', validate({ query: cityQuerySchema }), asyncHandler(wards));
publicRouter.get('/wards/:id/summary', validate({ params: wardParamsSchema }), asyncHandler(wardSummary));
