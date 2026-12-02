import crypto from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
import multer from 'multer';
import type { Request } from 'express';
import type { AuthUser } from '../../types/express';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { ValidationError, ForbiddenError, NotFoundError } from '../../common/errors/AppError';
import { putObject, deleteObject } from '../../services/storage.service';
import { Media } from '../../models';
import { toMediaDto } from './media.mapper';
import type { MediaItem } from '@civicpulse/contracts';

const MAX_IMAGE_BYTES = env.UPLOAD_MAX_IMAGE_MB * 1024 * 1024;
const MAX_VIDEO_BYTES = env.UPLOAD_MAX_VIDEO_MB * 1024 * 1024;
const MAX_FILE_BYTES = Math.max(MAX_IMAGE_BYTES, MAX_VIDEO_BYTES);

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm']);

export const mediaUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 10 },
}).single('file');

export interface UploadedFileLike {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

export interface ProcessMediaInput {
  file: UploadedFileLike;
  user: AuthUser;
  stage: 'report' | 'observation' | 'completion';
  caption?: string | null;
}

function detectFileType(buffer: Buffer): { mime: string; extension: string; kind: 'image' | 'video' } | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', extension: 'jpg', kind: 'image' };
  }
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: 'image/png', extension: 'png', kind: 'image' };
  }
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { mime: 'image/webp', extension: 'webp', kind: 'image' };
  }
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { mime: 'video/mp4', extension: 'mp4', kind: 'video' };
  }
  if (buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) {
    return { mime: 'video/webm', extension: 'webm', kind: 'video' };
  }
  return null;
}

export async function processAndStoreMedia(input: ProcessMediaInput): Promise<MediaItem & { storageKey?: string }> {
  const { file, user, stage } = input;
  if (!file?.buffer || file.size === 0) throw new ValidationError('Please choose a non-empty file to upload.');
  if (stage === 'completion' && !user.permissions.includes('evidence:upload')) {
    throw new ForbiddenError('Only authorised staff can upload completion evidence.');
  }

  const detected = detectFileType(file.buffer);
  if (!detected) throw new ValidationError('Unsupported file. Upload a JPEG, PNG or WebP image, or an MP4/WebM video.');

  const declared = file.mimetype.toLowerCase();
  if (declared !== detected.mime) {
    throw new ValidationError('The file content does not match its declared type.');
  }

  if (detected.kind === 'image') {
    if (!IMAGE_TYPES.has(detected.mime)) throw new ValidationError('Unsupported image type.');
    if (file.size > MAX_IMAGE_BYTES) throw new ValidationError(`Images must be ${env.UPLOAD_MAX_IMAGE_MB} MB or smaller.`);
  } else {
    if (!env.ALLOW_VIDEO_UPLOADS) throw new ValidationError('Video uploads are currently disabled.');
    if (!VIDEO_TYPES.has(detected.mime)) throw new ValidationError('Unsupported video type.');
    if (file.size > MAX_VIDEO_BYTES) throw new ValidationError(`Videos must be ${env.UPLOAD_MAX_VIDEO_MB} MB or smaller.`);
  }

  const checksum = crypto.createHash('sha256').update(file.buffer).digest('hex');
  const objectId = crypto.randomUUID();
  const citySegment = user.cityId;
  const originalKey = `originals/${citySegment}/${objectId}.${detected.extension}`;
  const publicKey = `public/${citySegment}/${objectId}.webp`;
  const thumbnailKey = `public/${citySegment}/${objectId}-thumb.webp`;

  let width: number | null = null;
  let height: number | null = null;
  let publicMime = detected.mime;

  const storedOriginal = await putObject(originalKey, file.buffer, detected.mime);
  let storedPublicKey: string | null = null;
  let storedThumbnailKey: string | null = null;

  if (detected.kind === 'image') {
    try {
      const pipeline = sharp(file.buffer, { failOn: 'error', limitInputPixels: 40_000_000 }).rotate();
      const metadata = await pipeline.metadata();
      if (!metadata.width || !metadata.height) throw new Error('Missing image dimensions');
      width = metadata.width;
      height = metadata.height;

      const sanitized = await sharp(file.buffer, { failOn: 'error', limitInputPixels: 40_000_000 })
        .rotate()
        .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82, effort: 4 })
        .toBuffer();
      const thumbnail = await sharp(file.buffer, { failOn: 'error', limitInputPixels: 40_000_000 })
        .rotate()
        .resize({ width: 480, height: 360, fit: 'cover', withoutEnlargement: true })
        .webp({ quality: 76, effort: 4 })
        .toBuffer();

      storedPublicKey = (await putObject(publicKey, sanitized, 'image/webp')).key;
      storedThumbnailKey = (await putObject(thumbnailKey, thumbnail, 'image/webp')).key;
      publicMime = 'image/webp';
    } catch (error) {
      logger.warn({ err: error, userId: user.id }, 'Image processing failed');
      await deleteObject(storedOriginal.key);
      if (storedPublicKey) await deleteObject(storedPublicKey);
      if (storedThumbnailKey) await deleteObject(storedThumbnailKey);
      throw new ValidationError('The image could not be processed. Please upload a different image.');
    }
  }

  const media = await Media.create({
    cityId: user.cityId,
    issueId: null,
    uploadedBy: user.id,
    storageKey: storedOriginal.key,
    derivativeKeys:
      detected.kind === 'image'
        ? { public: storedPublicKey, thumbnail: storedThumbnailKey }
        : { public: null, thumbnail: null },
    originalMimeType: detected.mime,
    mimeType: publicMime,
    sizeBytes: file.size,
    width,
    height,
    checksum,
    visibility: 'public',
    moderationStatus: 'approved',
    stage,
    caption: input.caption?.slice(0, 300) ?? null,
  });

  const dto = toMediaDto(media.toObject(), { staffAccess: true });
  return { ...dto, storageKey: storedOriginal.key };
}

export interface AttachMediaInput {
  mediaIds: string[];
  userId: string;
  cityId: string;
  issueId: string;
  stage: 'report' | 'observation' | 'completion';
}

export async function attachMediaToIssue(input: AttachMediaInput): Promise<void> {
  if (input.mediaIds.length === 0) return;
  const uniqueIds = [...new Set(input.mediaIds)];
  await validateMediaOwnership(uniqueIds, input.userId, input.cityId, input.issueId);
  await Media.updateMany(
    { _id: { $in: uniqueIds } },
    { $set: { issueId: input.issueId, stage: input.stage } },
  );
}

export async function validateMediaOwnership(
  mediaIds: string[],
  userId: string,
  cityId: string,
  issueId?: string,
): Promise<void> {
  if (mediaIds.length === 0) return;
  const uniqueIds = [...new Set(mediaIds)];
  const media = await Media.find({ _id: { $in: uniqueIds }, deletedAt: null });
  if (media.length !== uniqueIds.length) throw new ValidationError('One or more media items could not be found.');

  for (const item of media) {
    if (String(item.cityId) !== cityId) throw new ForbiddenError('Media belongs to a different city.');
    if (String(item.uploadedBy) !== userId) throw new ForbiddenError('You can only attach media you uploaded.');
    if (item.issueId && issueId && String(item.issueId) !== issueId) {
      throw new ValidationError('One or more media items are already attached to another report.');
    }
    if (item.issueId && !issueId) {
      throw new ValidationError('One or more media items are already attached to a report.');
    }
  }
}

export async function deleteMediaForUser(mediaId: string, userId: string): Promise<void> {
  const media = await Media.findById(mediaId).select('+storageKey +derivativeKeys.public +derivativeKeys.thumbnail');
  if (!media) throw new NotFoundError('Media');
  if (String(media.uploadedBy) !== userId) throw new ForbiddenError('You can only remove your own media.');
  if (media.issueId) {
    throw new ValidationError('Media attached to a submitted report cannot be deleted directly. Contact support or request moderation.');
  }
  media.deletedAt = new Date();
  await media.save();
  await deleteObject(media.storageKey);
  if (media.derivativeKeys?.public) await deleteObject(media.derivativeKeys.public);
  if (media.derivativeKeys?.thumbnail) await deleteObject(media.derivativeKeys.thumbnail);
}

export async function cleanupOrphanMedia(olderThanHours = 24): Promise<number> {
  const cutoff = new Date(Date.now() - olderThanHours * 60 * 60 * 1000);
  const orphans = await Media.find({ issueId: null, createdAt: { $lt: cutoff }, deletedAt: null })
    .select('+storageKey +derivativeKeys.public +derivativeKeys.thumbnail')
    .limit(200);
  let deleted = 0;
  for (const media of orphans) {
    await deleteObject(media.storageKey);
    if (media.derivativeKeys?.public) await deleteObject(media.derivativeKeys.public);
    if (media.derivativeKeys?.thumbnail) await deleteObject(media.derivativeKeys.thumbnail);
    media.deletedAt = new Date();
    await media.save();
    deleted += 1;
  }
  return deleted;
}

export function assertSingleUpload(req: Request): void {
  if (!req.file) throw new ValidationError('Please attach a file using the "file" field.');
}

export function allowedUploadDescription(): string {
  return `JPEG, PNG or WebP up to ${env.UPLOAD_MAX_IMAGE_MB} MB${env.ALLOW_VIDEO_UPLOADS ? `; MP4/WebM up to ${env.UPLOAD_MAX_VIDEO_MB} MB` : ''}.`;
}

export function mediaStorageKey(media: { storageKey?: string }): string {
  return media.storageKey ?? '';
}

export function extensionForMime(mime: string): string {
  return mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : mime === 'video/mp4' ? 'mp4' : mime === 'video/webm' ? 'webm' : 'jpg';
}

export function sanitizeFileName(name: string): string {
  return path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}
