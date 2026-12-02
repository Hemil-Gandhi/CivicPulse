import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { del, put } from '@vercel/blob';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { env } from '../config/env';
import { logger } from '../config/logger';

export interface StoredObject {
  key: string;
  contentType: string;
  size: number;
}

const localRoot = path.resolve(process.cwd(), env.LOCAL_UPLOAD_DIR);

let s3Client: S3Client | null = null;

function usesVercelBlob(): boolean {
  return env.STORAGE_DRIVER === 'vercel-blob';
}

function blobToken(): string {
  if (!env.BLOB_READ_WRITE_TOKEN) throw new Error('BLOB_READ_WRITE_TOKEN is not configured.');
  return env.BLOB_READ_WRITE_TOKEN;
}

function getS3(): S3Client {
  if (!s3Client) {
    s3Client = new S3Client({
      region: env.OBJECT_STORAGE_REGION,
      endpoint: env.OBJECT_STORAGE_ENDPOINT,
      forcePathStyle: env.OBJECT_STORAGE_FORCE_PATH_STYLE,
      credentials:
        env.OBJECT_STORAGE_ACCESS_KEY && env.OBJECT_STORAGE_SECRET_KEY
          ? {
              accessKeyId: env.OBJECT_STORAGE_ACCESS_KEY,
              secretAccessKey: env.OBJECT_STORAGE_SECRET_KEY,
            }
          : undefined,
    });
  }
  return s3Client;
}

function safeKey(key: string): string {
  const normalized = key.replace(/\\/g, '/').replace(/\.\.+/g, '.').replace(/^\/+/, '');
  if (!/^[a-zA-Z0-9/_.-]+$/.test(normalized)) throw new Error('Invalid storage key');
  return normalized;
}

function localPath(key: string): string {
  const resolved = path.resolve(localRoot, safeKey(key));
  if (!resolved.startsWith(localRoot)) throw new Error('Invalid storage path');
  return resolved;
}

// Vercel Blob addresses objects by their public URL. The URL is stored as the
// key so the same media model works with local disk, S3 and Blob deployments.
function blobUrl(key: string): string {
  if (!/^https?:\/\//i.test(key)) throw new Error('Invalid blob object reference');
  return key;
}

export async function putObject(key: string, body: Buffer, contentType: string): Promise<StoredObject> {
  const safe = safeKey(key);
  if (usesVercelBlob()) {
    const blob = await put(safe, body, {
      access: 'public',
      token: blobToken(),
      contentType,
      addRandomSuffix: false,
    });
    return { key: blob.url, contentType, size: body.byteLength };
  }
  if (env.STORAGE_DRIVER === 's3') {
    await getS3().send(
      new PutObjectCommand({
        Bucket: env.OBJECT_STORAGE_BUCKET,
        Key: safe,
        Body: body,
        ContentType: contentType,
        ServerSideEncryption: 'AES256',
      }),
    );
  } else {
    const target = localPath(safe);
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await fsp.writeFile(target, body);
  }
  return { key: safe, contentType, size: body.byteLength };
}

export async function getObjectBuffer(key: string): Promise<Buffer> {
  if (usesVercelBlob()) {
    const response = await fetch(blobUrl(key));
    if (!response.ok) throw new Error('Object not found');
    return Buffer.from(await response.arrayBuffer());
  }
  const safe = safeKey(key);
  if (env.STORAGE_DRIVER === 's3') {
    const response = await getS3().send(
      new GetObjectCommand({ Bucket: env.OBJECT_STORAGE_BUCKET, Key: safe }),
    );
    if (!response.Body) throw new Error('Object not found');
    const bytes = await response.Body.transformToByteArray();
    return Buffer.from(bytes);
  }
  return fsp.readFile(localPath(safe));
}

export async function getObjectStream(key: string): Promise<Readable> {
  if (usesVercelBlob()) {
    const response = await fetch(blobUrl(key));
    if (!response.ok || !response.body) throw new Error('Object not found');
    return Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);
  }
  const safe = safeKey(key);
  if (env.STORAGE_DRIVER === 's3') {
    const response = await getS3().send(
      new GetObjectCommand({ Bucket: env.OBJECT_STORAGE_BUCKET, Key: safe }),
    );
    if (!response.Body) throw new Error('Object not found');
    return response.Body as Readable;
  }
  const target = localPath(safe);
  await fsp.access(target, fs.constants.R_OK);
  return fs.createReadStream(target);
}

export async function deleteObject(key: string): Promise<void> {
  try {
    if (usesVercelBlob()) {
      await del(blobUrl(key), { token: blobToken() });
      return;
    }
    const safe = safeKey(key);
    if (env.STORAGE_DRIVER === 's3') {
      await getS3().send(new DeleteObjectCommand({ Bucket: env.OBJECT_STORAGE_BUCKET, Key: safe }));
    } else {
      await fsp.unlink(localPath(safe));
    }
  } catch (error) {
    logger.warn({ err: error, key }, 'Failed to delete storage object');
  }
}

export async function storageReady(): Promise<boolean> {
  if (usesVercelBlob()) {
    return Boolean(env.BLOB_READ_WRITE_TOKEN);
  }
  if (env.STORAGE_DRIVER === 'local') {
    try {
      await fsp.mkdir(localRoot, { recursive: true });
      await fsp.access(localRoot, fs.constants.W_OK);
      return true;
    } catch {
      return false;
    }
  }
  try {
    // A lightweight check: list is expensive; verify credentials/config exist.
    return Boolean(env.OBJECT_STORAGE_BUCKET && env.OBJECT_STORAGE_ENDPOINT);
  } catch {
    return false;
  }
}

export function storageDescription(): string {
  if (usesVercelBlob()) return 'vercel-blob';
  return env.STORAGE_DRIVER === 's3' ? `s3:${env.OBJECT_STORAGE_BUCKET}` : `local:${localRoot}`;
}
