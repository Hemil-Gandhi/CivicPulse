import { logger } from '../config/logger';
import { Notification, User } from '../models';
import type { NotificationType } from '@civicpulse/contracts';
import { sendMail } from './mailer.service';
import { emitToUser } from './socket.service';

export interface NotificationPayload {
  type: NotificationType;
  title: string;
  body: string;
  cityId: string;
  issueId?: string | null;
  data?: Record<string, unknown>;
  emailSubject?: string;
  emailText?: string;
  isSynthetic?: boolean;
}

export async function notifyUser(userId: string, payload: NotificationPayload): Promise<void> {
  await notifyUsers([userId], payload);
}

export async function notifyUsers(userIds: string[], payload: NotificationPayload): Promise<void> {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return;
  const users = await User.find({ _id: { $in: unique }, isActive: true }).select(
    'notificationPreferences email preferredLanguage',
  );
  if (users.length === 0) return;

  for (const user of users) {
    const inApp = user.notificationPreferences?.inApp ?? true;
    const email = user.notificationPreferences?.email ?? false;
    if (!inApp && !email) continue;

    const channels: string[] = [];
    if (inApp) channels.push('in_app');
    if (email && user.email) channels.push('email');

    const notification = await Notification.create({
      userId: user._id,
      cityId: payload.cityId,
      issueId: payload.issueId ?? null,
      type: payload.type,
      title: payload.title.slice(0, 200),
      body: payload.body.slice(0, 1000),
      data: payload.data ?? {},
      deliveryChannels: channels,
      deliveryStatus: 'sent',
      isSynthetic: payload.isSynthetic ?? false,
    });

    if (inApp) {
      emitToUser(String(user._id), 'notification:new', {
        id: String(notification._id),
        type: notification.type,
        title: notification.title,
        body: notification.body,
        data: notification.data,
        readAt: null,
        createdAt: notification.createdAt,
      });
    }

    if (email && user.email) {
      const result = await sendMail({
        to: user.email,
        subject: payload.emailSubject ?? payload.title,
        text: payload.emailText ?? payload.body,
      });
      if (!result) {
        await Notification.updateOne(
          { _id: notification._id },
          { $set: { deliveryStatus: 'failed' } },
        ).catch(() => undefined);
      }
    }
  }
  logger.debug({ recipients: users.length, type: payload.type }, 'Notifications dispatched');
}

export async function notifyStaffRoles(input: {
  cityId: string;
  roles: string[];
  payload: NotificationPayload;
  departmentId?: string | null;
}): Promise<void> {
  const filter: Record<string, unknown> = {
    cityId: input.cityId,
    roles: { $in: input.roles },
    isActive: true,
  };
  if (input.departmentId) {
    filter['$or'] = [{ departmentIds: input.departmentId }, { roles: { $in: ['city_admin', 'supervisor'] } }];
  }
  const users = await User.find(filter).select('_id');
  await notifyUsers(users.map((user) => String(user._id)), input.payload);
}
