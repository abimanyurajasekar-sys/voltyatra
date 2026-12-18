import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { logger } from './logger.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { buildRateLimiters } from './middleware/rateLimit.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createAuthRouter } from './routes/auth.js';
import { createMetaRouter } from './routes/meta.js';
import { createRoutesRouter } from './routes/routes.js';
import { createChargersRouter } from './routes/chargers.js';
import { createAdminRouter } from './routes/admin.js';
import { createEventsRouter } from './routes/events.js';

export function createApp(db, { rateLimitOverrides } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers (relaxed CSP & Referrer-Policy for map tile servers)
  app.use(
    helmet({
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'img-src': [
            "'self'",
            'data:',
            'blob:',
            'https://server.arcgisonline.com',
            'https://tile.openstreetmap.org',
            'https://*.tile.openstreetmap.org',
          ],
          'connect-src': ["'self'", 'https://router.project-osrm.org', 'https://api.openchargemap.io'],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );

  const corsOrigins =
    config.corsOrigin === '*'
      ? true
      : config.corsOrigin.split(',').map((s) => s.trim());
  app.use(cors({ origin: corsOrigins, credentials: true }));

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  // Request logger (never logs Authorization headers, passwords, or tokens)
  app.use((req, res, next) => {
    const start = performance.now();
    res.on('finish', () => {
      if (req.path === '/api/health') return;
      logger.info('http_request', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Math.round((performance.now() - start) * 10) / 10,
      });
    });
    next();
  });

  const { requireAuth, requireRole } = createAuthMiddleware(db);
  const { apiLimiter, planLimiter, authLimiter } = buildRateLimiters(rateLimitOverrides);

  app.use('/api', apiLimiter);
  app.use('/api/events', createEventsRouter());
  app.use('/api', createMetaRouter(db));
  app.use('/api/auth', createAuthRouter(db, { requireAuth, authLimiter }));
  app.use('/api', createRoutesRouter(db, { requireAuth, planLimiter }));
  app.use('/api/chargers', createChargersRouter(db, { requireAuth, requireRole }));
  app.use('/api/admin', createAdminRouter(db, { requireAuth, requireRole }));

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Serve built React frontend in production/one-command mode
  const clientDist = path.join(config.rootDir, 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      return res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
