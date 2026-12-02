import mongoose from 'mongoose';
import type { Notification } from '@civicpulse/contracts';
import type { AuthUser } from '../../types/express';
import { NotFoundError } from '../../common/errors/AppError';
import { asRecord, idOf, isoDate } from '../../common/utils/lean';
import { Notification as NotificationModel } from '../../models';

function toNotificationDto(doc: unknown): Notification {
  const record = asRecord(doc);
  return {
    id: idOf(record) ?? '',
    type: (record['type'] as Notification['type']) ?? 'system',
    title: String(record['title'] ?? ''),
    body: String(record['body'] ?? ''),
    data: (record['data'] as Record<string, unknown>) ?? {},
    readAt: isoDate(record['readAt']),
    createdAt: isoDate(record['createdAt']) ?? new Date(0).toISOString(),
  };
}

export async function listNotifications(
  user: AuthUser,
  query: { page: number; pageSize: number; unreadOnly: boolean },
) {
  const filter: Record<string, unknown> = { userId: user.id };
  if (query.unreadOnly) filter['readAt'] = null;
  const [docs, total, unreadCount] = await Promise.all([
    NotificationModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .lean(),
    NotificationModel.countDocuments(filter),
    NotificationModel.countDocuments({ userId: user.id, readAt: null }),
  ]);
  return {
    items: docs.map(toNotificationDto),
    total,
    page: query.page,
    pageSize: query.pageSize,
    unreadCount,
  };
}

export async function getUnreadCount(user: AuthUser): Promise<number> {
  return NotificationModel.countDocuments({ userId: user.id, readAt: null });
}

export async function markNotificationRead(user: AuthUser, notificationId: string): Promise<Notification> {
  if (!mongoose.isValidObjectId(notificationId)) throw new NotFoundError('Notification');
  const updated = await NotificationModel.findOneAndUpdate(
    { _id: notificationId, userId: user.id },
    { $set: { readAt: new Date() } },
    { new: true },
  ).lean();
  if (!updated) throw new NotFoundError('Notification');
  return toNotificationDto(updated);
}

export async function markAllNotificationsRead(user: AuthUser): Promise<{ updated: number }> {
  const result = await NotificationModel.updateMany(
    { userId: user.id, readAt: null },
    { $set: { readAt: new Date() } },
  );
  return { updated: result.modifiedCount };
}

export async function deleteNotification(user: AuthUser, notificationId: string): Promise<void> {
  if (!mongoose.isValidObjectId(notificationId)) throw new NotFoundError('Notification');
  const result = await NotificationModel.deleteOne({ _id: notificationId, userId: user.id });
  if (result.deletedCount === 0) throw new NotFoundError('Notification');
}
