import type { MediaItem } from '@civicpulse/contracts';
import { asRecord, idOf, isoDate, numberValue } from '../../common/utils/lean';
import { buildSignedMediaUrl, publicMediaUrl } from '../../common/utils/crypto';

export interface MediaMapperOptions {
  /** Staff may receive short-lived access to the private original evidence. */
  staffAccess?: boolean;
}

export function toMediaDto(media: unknown, options: MediaMapperOptions = {}): MediaItem {
  const record = asRecord(media);
  const id = idOf(record) ?? '';
  const derivatives = asRecord(record['derivativeKeys']);
  const moderationStatus = (record['moderationStatus'] as MediaItem['moderationStatus']) ?? 'pending';
  const visibility = (record['visibility'] as MediaItem['visibility']) ?? 'public';
  const deleted = Boolean(record['deletedAt']);
  const publicVisible = !deleted && visibility === 'public' && moderationStatus !== 'rejected' && moderationStatus !== 'restricted';
  const hasPublic = Boolean(derivatives['public']);
  const externalUrl = typeof record['externalUrl'] === 'string' ? record['externalUrl'] : null;

  let publicUrl: string | null = null;
  let thumbnailUrl: string | null = null;
  if (publicVisible && externalUrl) {
    publicUrl = externalUrl;
    thumbnailUrl = externalUrl;
  } else if (publicVisible && hasPublic) {
    publicUrl = publicMediaUrl(id);
    if (derivatives['thumbnail']) thumbnailUrl = `${publicMediaUrl(id)}?variant=thumbnail`;
  } else if (options.staffAccess && !deleted) {
    publicUrl = buildSignedMediaUrl(id, 'original', 600);
    thumbnailUrl = derivatives['thumbnail'] ? buildSignedMediaUrl(id, 'thumbnail', 600) : null;
  }

  return {
    id,
    mimeType: String(record['mimeType'] ?? 'application/octet-stream'),
    sizeBytes: numberValue(record['sizeBytes']),
    width: typeof record['width'] === 'number' ? record['width'] : undefined,
    height: typeof record['height'] === 'number' ? record['height'] : undefined,
    visibility,
    moderationStatus,
    publicUrl,
    thumbnailUrl,
    createdAt: isoDate(record['createdAt']) ?? new Date(0).toISOString(),
    caption: typeof record['caption'] === 'string' ? record['caption'] : null,
  };
}

export function toMediaDtoList(media: unknown[], options: MediaMapperOptions = {}): MediaItem[] {
  return media.filter(Boolean).map((item) => toMediaDto(item, options));
}
