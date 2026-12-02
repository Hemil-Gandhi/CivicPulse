import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import mongoose from 'mongoose';
import { env } from './config/env';
import { logger } from './config/logger';
import { databaseReady } from './config/db';
import { redisReady } from './config/redis';
import { requestIdMiddleware } from './common/middleware/requestId';
import { sanitizeRequest } from './common/middleware/sanitize';
import { globalLimiter } from './common/middleware/rateLimit';
import { errorHandler, notFoundHandler } from './common/middleware/errorHandler';
import { storageDescription, storageReady } from './services/storage.service';
import { authRouter } from './modules/auth/auth.routes';
import { issueRouter } from './modules/issues/issue.routes';
import { meRouter } from './modules/issues/me.routes';
import { mediaRouter } from './modules/media/media.routes';
import { operationsRouter } from './modules/operations/operations.routes';
import { notificationRouter } from './modules/notifications/notification.routes';
import { analyticsRouter } from './modules/analytics/analytics.routes';
import { adminRouter } from './modules/admin/admin.routes';
import { publicRouter } from './modules/public/public.routes';
import { buildOpenApiDocument } from './docs/openapi';

// The Angular production build is served from the same origin as the API so a
// single public URL exposes the app, the API and uploaded media.
const webDistPath = path.resolve(__dirname, '../../web/dist/web/browser');
const hasWebApp = fs.existsSync(path.join(webDistPath, 'index.html'));

function docsHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>CivicPulse API documentation</title>
  <style>
    :root { color-scheme: light; --ink:#0f172a; --muted:#475569; --line:#e2e8f0; --accent:#0f766e; --bg:#f8fafc; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; background:var(--bg); color:var(--ink); }
    header { background:#0b1f33; color:#fff; padding:2rem 1.25rem; }
    main { max-width: 1080px; margin: 0 auto; padding: 1.5rem 1.25rem 4rem; }
    h1 { margin:0 0 .4rem; font-size:1.6rem; }
    p { line-height:1.6; }
    .badge { display:inline-block; background:#134e4a; color:#99f6e4; border-radius:999px; padding:.2rem .7rem; font-size:.78rem; margin-top:.5rem; }
    .notice { border:1px solid #fde68a; background:#fffbeb; padding:1rem; border-radius:12px; margin:1rem 0 1.5rem; }
    .tag { margin-top:2rem; font-size:1.15rem; border-bottom:1px solid var(--line); padding-bottom:.4rem; }
    .op { background:#fff; border:1px solid var(--line); border-radius:12px; padding:.9rem 1rem; margin:.7rem 0; }
    .method { display:inline-block; min-width:4.3rem; text-align:center; border-radius:6px; padding:.15rem .4rem; font-weight:700; font-size:.75rem; margin-right:.6rem; background:#e2e8f0; }
    .get { background:#dbeafe; color:#1e40af; } .post { background:#dcfce7; color:#166534; }
    .patch { background:#fef3c7; color:#92400e; } .put { background:#ede9fe; color:#5b21b6; } .delete { background:#fee2e2; color:#991b1b; }
    .path { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size:.9rem; }
    .summary { color:var(--muted); font-size:.88rem; margin-top:.3rem; }
    a { color:var(--accent); }
    .disclaimer { font-size:.85rem; color:var(--muted); }
  </style>
</head>
<body>
  <header>
    <h1>CivicPulse API</h1>
    <div>Versioned REST API for civic reporting, verification and municipal operations.</div>
    <span class="badge">OpenAPI 3.1</span>
  </header>
  <main>
    <div class="notice">
      <strong>Deployment note.</strong> This deployment may contain synthetic demonstration data. Service targets shown in the product are CivicPulse demonstration targets, not official municipal SLAs, unless a participating authority has approved them in writing.
    </div>
    <p>
      Machine-readable specification: <a href="/api/v1/openapi.json">/api/v1/openapi.json</a>.
      Authentication uses a short-lived bearer access token. Browser sessions use an HttpOnly refresh cookie plus an <code>X-CSRF-Token</code> double-submit header for refresh and logout.
      Report submission requires an <code>Idempotency-Key</code> header.
    </p>
    <div id="spec">Loading endpoint index...</div>
    <p class="disclaimer">All error responses follow <code>{ success: false, error: { code, message, details? }, meta: { requestId } }</code>.</p>
  </main>
  <script>
    fetch('/api/v1/openapi.json').then(function (r) { return r.json(); }).then(function (spec) {
      var root = document.getElementById('spec');
      root.innerHTML = '';
      var tags = {};
      Object.keys(spec.paths).forEach(function (path) {
        Object.keys(spec.paths[path]).forEach(function (method) {
          var op = spec.paths[path][method];
          var tag = (op.tags && op.tags[0]) || 'Other';
          (tags[tag] = tags[tag] || []).push({ path: path, method: method, summary: op.summary || '' });
        });
      });
      Object.keys(tags).forEach(function (tag) {
        var heading = document.createElement('div');
        heading.className = 'tag';
        heading.textContent = tag;
        root.appendChild(heading);
        tags[tag].forEach(function (entry) {
          var row = document.createElement('div');
          row.className = 'op';
          var method = document.createElement('span');
          method.className = 'method ' + entry.method;
          method.textContent = entry.method.toUpperCase();
          var path = document.createElement('span');
          path.className = 'path';
          path.textContent = '/api/v1' + entry.path;
          var summary = document.createElement('div');
          summary.className = 'summary';
          summary.textContent = entry.summary;
          row.appendChild(method);
          row.appendChild(path);
          row.appendChild(summary);
          root.appendChild(row);
        });
      });
    }).catch(function () {
      document.getElementById('spec').textContent = 'The OpenAPI index could not be loaded. Fetch /api/v1/openapi.json directly.';
    });
  </script>
</body>
</html>`;
}

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY ? 1 : false);

  app.use(requestIdMiddleware);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as Request).id ?? 'unknown',
      autoLogging: {
        ignore: (req) => req.url === '/health' || req.url === '/health/ready',
      },
      customLogLevel: (_req, res, error) => {
        if (error || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
    }),
  );

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.webOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Authorization',
        'Content-Type',
        'X-CSRF-Token',
        'Idempotency-Key',
        'X-Request-Id',
        'Accept-Language',
      ],
      exposedHeaders: ['X-Request-Id', 'Idempotent-Replayed', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset'],
      maxAge: 600,
    }),
  );

  app.use(compression());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());
  app.use(sanitizeRequest);
  app.use(globalLimiter);

  app.get('/health', (req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'civicpulse-api',
      version: '1.0.0',
      environment: env.NODE_ENV,
      uptimeSeconds: Math.round(process.uptime()),
      requestId: req.id,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/health/ready', async (_req: Request, res: Response) => {
    const [database, storage, redis] = await Promise.all([
      databaseReady(),
      storageReady(),
      redisReady(),
    ]);
    const ready = database && storage;
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'not_ready',
      checks: {
        database: database ? 'up' : 'down',
        storage: storage ? 'up' : 'down',
        redis: redis ? 'up' : env.REDIS_URL ? 'degraded' : 'not_configured',
        databaseName: mongoose.connection.name ?? null,
      },
      dependencies: {
        queue: env.REDIS_URL ? (redis ? 'redis' : 'in_process_fallback') : 'in_process',
        storage: storageDescription(),
        aiService: env.AI_ENABLED ? 'enabled' : 'disabled',
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api-docs', (_req: Request, res: Response) => {
    res.redirect(302, '/api/v1/docs');
  });

  app.get('/api/v1', (_req: Request, res: Response) => {
    res.json({
      name: 'CivicPulse API',
      version: '1.0.0',
      documentation: '/api/v1/docs',
      openapi: '/api/v1/openapi.json',
      health: '/health',
      demoMode: env.DEMO_MODE,
      disclaimer: env.DEMO_MODE
        ? 'Demonstration environment. Data may be synthetic. Service targets are not official municipal SLAs unless approved by a participating authority.'
        : 'Operated under the agreements recorded by the deploying authority.',
    });
  });

  app.get('/api/v1/openapi.json', (_req: Request, res: Response) => {
    res.json(buildOpenApiDocument());
  });

  app.get('/api/v1/docs', (_req: Request, res: Response) => {
    res.type('html').send(docsHtml());
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/issues', issueRouter);
  app.use('/api/v1/me', meRouter);
  app.use('/api/v1/media', mediaRouter);
  app.use('/api/v1/operations', operationsRouter);
  app.use('/api/v1/notifications', notificationRouter);
  app.use('/api/v1/analytics', analyticsRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1', publicRouter);

  if (hasWebApp) {
    app.use(
      express.static(webDistPath, {
        index: false,
        maxAge: env.isProduction ? '1y' : 0,
        immutable: env.isProduction,
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );

    // SPA fallback for Angular client routes. Unknown API, health and static
    // asset paths still receive the normal JSON/404 responses.
    app.get('*', (req: Request, res: Response, next) => {
      if (
        req.path.startsWith('/api') ||
        req.path.startsWith('/health') ||
        req.path.includes('.')
      ) {
        next();
        return;
      }
      res.sendFile(path.join(webDistPath, 'index.html'));
    });
  } else {
    app.get('/', (_req: Request, res: Response) => {
      res.redirect(302, '/api/v1/docs');
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
