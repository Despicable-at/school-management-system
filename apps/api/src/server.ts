import express from 'express';
import type { RequestHandler } from 'express';
import cors from 'cors';
import { createRequire } from 'node:module';
import { rateLimit } from 'express-rate-limit';
import { env } from './config.js';
import { pool } from './db.js';
import { authRouter } from './routes/auth.js';
import { schoolRouter } from './routes/school.js';
import { syncAcademicCalendar } from './services/academic-calendar.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { PostgresRateLimitStore } from './services/postgres-rate-limit-store.js';

// Helmet 8's CommonJS callable export can be mis-identified by TypeScript's
// NodeNext declaration resolution. Load its CommonJS runtime entry explicitly
// and describe the middleware factory used by this server.
const nodeRequire = createRequire(import.meta.url);
type HelmetFactory = () => RequestHandler;
const helmet = nodeRequire('helmet') as HelmetFactory;

const app = express();
// Vercel overwrites forwarded-IP headers at its edge. Trust only the single
// platform proxy so req.ip-based limiting/audit logs use the client address.
if (process.env.VERCEL === '1') app.set('trust proxy', 1);
const allowedOrigins = env.ADMIN_WEB_ORIGIN.split(',').map(value => value.trim().replace(/\/$/, '')).filter(Boolean);

app.disable('x-powered-by');
app.use(helmet());
// API responses include student and staff records; never allow shared/browser caching.
app.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(cors({
  origin: (origin, callback) => {
    // Native/mobile clients and server-to-server requests may not send Origin.
    if (!origin || allowedOrigins.includes(origin.replace(/\/$/, ''))) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS.'));
  },
  credentials: false,
}));
app.use(rateLimit({
  windowMs: 60_000,
  limit: 180,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  store: new PostgresRateLimitStore(pool, env.JWT_SECRET, 'api-global'),
}));
// Apply the payload-size cap after IP throttling to avoid parsing large bodies
// for clients that have already exceeded the API request budget.
app.use(express.json({ limit: '1mb' }));

// A friendly root response avoids confusing a healthy API with a missing homepage.
// Database readiness is checked separately by /api/v1/health.
app.get('/', (_req, res) => {
  res.json({
    service: 'green-leaf-school-api',
    status: 'running',
    healthCheck: '/api/v1/health',
  });
});

app.get('/api/v1/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', service: 'green-leaf-school-api', database: 'connected' });
  } catch {
    res.status(503).json({ status: 'degraded', service: 'green-leaf-school-api', database: 'unavailable' });
  }
});

app.use('/api/v1/auth', authRouter);
app.use('/api/v1', schoolRouter);
app.use(notFound);
app.use(errorHandler);

// Vercel runs this Express application as a serverless function. Exporting the
// app lets Vercel manage the HTTP server lifecycle. Local development still
// starts the normal long-running listener with `npm run dev:api`.
if (process.env.VERCEL !== '1') {
  void syncAcademicCalendar(true).catch(error => console.error('Initial academic calendar sync failed:', error));

  // Keep the date-derived academic calendar fresh during local development.
  // On Vercel, do not rely on timers: serverless instances can scale to zero.
  // The authenticated schoolRouter middleware runs the same idempotent sync
  // when the first protected API request arrives after a date transition.
  const calendarSyncTimer = setInterval(() => {
    void syncAcademicCalendar(true).catch(error => console.error('Scheduled academic calendar sync failed:', error));
  }, 60_000);
  calendarSyncTimer.unref();

  const server = app.listen(env.PORT, () => {
    console.log(`Green Leaf School API listening on http://localhost:${env.PORT}`);
  });

  async function shutdown(signal: string) {
    clearInterval(calendarSyncTimer);
    console.log(`${signal} received. Closing API connections...`);
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  }

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

export default app;
