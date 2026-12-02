import type { Server as HttpServer } from 'node:http';
import { Server as SocketServer, type Socket } from 'socket.io';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { verifyAccessToken } from '../modules/auth/token.service';

let io: SocketServer | null = null;

export function initSocket(httpServer: HttpServer): SocketServer | null {
  if (!env.SOCKET_ENABLED) {
    logger.info('Socket.IO disabled by configuration');
    return null;
  }
  io = new SocketServer(httpServer, {
    cors: {
      origin: env.webOrigins,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    path: '/socket.io',
  });

  io.use((socket: Socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ??
        (typeof socket.handshake.query.token === 'string' ? socket.handshake.query.token : undefined);
      if (!token) {
        next(new Error('Authentication required'));
        return;
      }
      const payload = verifyAccessToken(token);
      socket.data.userId = payload.sub;
      socket.data.cityId = payload.cityId;
      next();
    } catch {
      next(new Error('Invalid session'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string;
    if (userId) socket.join(`user:${userId}`);
    socket.emit('connected', { ok: true });
  });

  logger.info('Socket.IO initialised');
  return io;
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  if (!io || !userId) return;
  io.to(`user:${userId}`).emit(event, payload);
}

export function emitToCity(cityId: string, event: string, payload: unknown): void {
  if (!io) return;
  io.to(`city:${cityId}`).emit(event, payload);
}

export async function closeSocket(): Promise<void> {
  if (io) {
    await io.close();
    io = null;
  }
}
