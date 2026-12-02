import { Router } from 'express';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { authenticate } from '../../common/middleware/auth';
import { validate } from '../../common/middleware/validate';
import { sendSuccess, sendNoContent } from '../../common/utils/response';
import {
  deleteNotification,
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notification.service';

const listQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    unreadOnly: z.enum(['true', 'false']).optional().transform((value) => value === 'true'),
  })
  .strict();

const notificationParamsSchema = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid identifier.') }).strict();

async function list(req: Request, res: Response): Promise<void> {
  const result = await listNotifications(req.user!, req.query as never);
  sendSuccess(req, res, result.items, {
    meta: {
      page: result.page,
      pageSize: result.pageSize,
      total: result.total,
      unreadCount: result.unreadCount,
    },
  });
}

async function unreadCount(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, { unreadCount: await getUnreadCount(req.user!) });
}

async function markRead(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await markNotificationRead(req.user!, String(req.params['id'])));
}

async function markAllRead(req: Request, res: Response): Promise<void> {
  sendSuccess(req, res, await markAllNotificationsRead(req.user!));
}

async function remove(req: Request, res: Response): Promise<void> {
  await deleteNotification(req.user!, String(req.params['id']));
  sendNoContent(res);
}

export const notificationRouter = Router();

notificationRouter.use(authenticate);
notificationRouter.get('/', validate({ query: listQuerySchema }), asyncHandler(list));
notificationRouter.get('/unread-count', asyncHandler(unreadCount));
notificationRouter.post('/read-all', asyncHandler(markAllRead));
notificationRouter.post('/:id/read', validate({ params: notificationParamsSchema }), asyncHandler(markRead));
notificationRouter.delete('/:id', validate({ params: notificationParamsSchema }), asyncHandler(remove));
