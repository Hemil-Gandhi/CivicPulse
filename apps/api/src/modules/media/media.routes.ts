import { Router } from 'express';
import { z } from 'zod';
import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { authenticate } from '../../common/middleware/auth';
import { validate } from '../../common/middleware/validate';
import { uploadLimiter } from '../../common/middleware/rateLimit';
import { ForbiddenError, NotFoundError, ValidationError } from '../../common/errors/AppError';
import { sendSuccess, sendCreated, sendNoContent } from '../../common/utils/response';
import { buildSignedMediaUrl, verifyMediaSignature } from '../../common/utils/crypto';
import { getObjectStream } from '../../services/storage.service';
import { Media } from '../../models';
import {
  deleteMediaForUser,
  mediaUploadMiddleware,
  processAndStoreMedia,
} from './media.service';
import { toMediaDto } from './media.mapper';

const uploadBodySchema = z
  .object({
    stage: z.enum(['report', 'observation', 'completion']).default('report'),
    caption: z.string().trim().max(300).optional(),
  })
  .strict();

const mediaParamsSchema = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid identifier.') }).strict();
const fileQuerySchema = z
  .object({
    variant: z.enum(['public', 'thumbnail', 'original']).default('public'),
    exp: z.coerce.number().int(),
    sig: z.string().min(10).max(200),
  })
  .strict();

function isStaff(user: { roles: string[]; permissions: string[]; cityId: string }, media: Record<string, any>): boolean {
  if (String(media['cityId']) !== user.cityId) return false;
  return (
    user.roles.includes('city_admin') ||
    user.roles.includes('supervisor') ||
    user.roles.includes('department_operator') ||
    user.roles.includes('field_worker') ||
    user.roles.includes('platform_admin')
  );
}

async function upload(req: Request, res: Response): Promise<void> {
  if (!req.file) throw new ValidationError('Choose a file to upload.');
  const body = req.body as { stage?: 'report' | 'observation' | 'completion'; caption?: string };
  const media = await processAndStoreMedia({
    file: req.file,
    user: req.user!,
    stage: body.stage ?? 'report',
    caption: body.caption ?? null,
  });
  const { storageKey: _storageKey, ...dto } = media;
  sendCreated(req, res, dto);
}

async function access(req: Request, res: Response): Promise<void> {
  const mediaId = String(req.params['id']);
  if (!mongoose.isValidObjectId(mediaId)) throw new NotFoundError('Media');
  const media = await Media.findById(mediaId).select('+storageKey +derivativeKeys.public +derivativeKeys.thumbnail').lean();
  if (!media || media.deletedAt) throw new NotFoundError('Media');
  const owner = String(media.uploadedBy) === req.user!.id;
  if (!owner && !isStaff(req.user!, media as unknown as Record<string, any>)) {
    throw new ForbiddenError('You do not have access to this media.');
  }
  const dto = toMediaDto(media, { staffAccess: true });
  sendSuccess(req, res, {
    media: dto,
    signed: {
      original: buildSignedMediaUrl(mediaId, 'original', 600),
      thumbnail: media.derivativeKeys?.thumbnail ? buildSignedMediaUrl(mediaId, 'thumbnail', 600) : null,
      public: dto.publicUrl,
    },
    expiresInSeconds: 600,
    note: 'Original evidence is private and access is logged. Do not download or share it beyond the operational need.',
  });
}

async function servePublic(req: Request, res: Response): Promise<void> {
  const mediaId = String(req.params['id']);
  if (!mongoose.isValidObjectId(mediaId)) throw new NotFoundError('Media');
  const media = await Media.findById(mediaId).select('+derivativeKeys.public +derivativeKeys.thumbnail').lean();
  if (!media || media.deletedAt) throw new NotFoundError('Media');
  if (media.visibility !== 'public' || media.moderationStatus === 'rejected' || media.moderationStatus === 'restricted') {
    throw new NotFoundError('Media');
  }
  const variant = req.query['variant'] === 'thumbnail' ? 'thumbnail' : 'public';
  const key = variant === 'thumbnail' ? media.derivativeKeys?.thumbnail : media.derivativeKeys?.public;
  if (!key) throw new NotFoundError('Media');
  const stream = await getObjectStream(key);
  res.setHeader('Content-Type', 'image/webp');
  res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  stream.on('error', () => {
    if (!res.headersSent) res.status(404).end();
  });
  stream.pipe(res);
}

async function serveSigned(req: Request, res: Response): Promise<void> {
  const mediaId = String(req.params['id']);
  const { variant, exp, sig } = req.query as unknown as { variant: 'public' | 'thumbnail' | 'original'; exp: number; sig: string };
  if (!mongoose.isValidObjectId(mediaId)) throw new NotFoundError('Media');
  if (!verifyMediaSignature(mediaId, variant, exp, sig)) throw new ForbiddenError('This media link is invalid or has expired.');
  const media = await Media.findById(mediaId).select('+storageKey +derivativeKeys.public +derivativeKeys.thumbnail').lean();
  if (!media || media.deletedAt) throw new NotFoundError('Media');
  const key =
    variant === 'original'
      ? media.storageKey
      : variant === 'thumbnail'
        ? media.derivativeKeys?.thumbnail
        : media.derivativeKeys?.public;
  if (!key) throw new NotFoundError('Media');
  const stream = await getObjectStream(key);
  res.setHeader('Content-Type', variant === 'original' ? media.originalMimeType : 'image/webp');
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  stream.on('error', () => {
    if (!res.headersSent) res.status(404).end();
  });
  stream.pipe(res);
}

async function remove(req: Request, res: Response): Promise<void> {
  await deleteMediaForUser(String(req.params['id']), req.user!.id);
  sendNoContent(res);
}

export const mediaRouter = Router();

mediaRouter.get('/:id/public', validate({ params: mediaParamsSchema }), asyncHandler(servePublic));
mediaRouter.get(
  '/:id/file',
  validate({ params: mediaParamsSchema, query: fileQuerySchema }),
  asyncHandler(serveSigned),
);
mediaRouter.post(
  '/upload',
  authenticate,
  uploadLimiter,
  mediaUploadMiddleware,
  validate({ body: uploadBodySchema }),
  asyncHandler(upload),
);
mediaRouter.get('/:id/access', authenticate, validate({ params: mediaParamsSchema }), asyncHandler(access));
mediaRouter.delete('/:id', authenticate, validate({ params: mediaParamsSchema }), asyncHandler(remove));
