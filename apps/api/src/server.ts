import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config.js';
import { pool } from './db.js';
import { authRouter } from './routes/auth.js';
import { schoolRouter } from './routes/school.js';
import { syncAcademicCalendar } from './services/academic-calendar.js';
import { errorHandler, notFound } from './middleware/errors.js';

const app = express();
const allowedOrigins = env.ADMIN_WEB_ORIGIN.split(',').map(value => value.trim()).filter(Boolean);

app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: (origin, callback) => {
  if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
  return callback(new Error('Origin is not allowed by CORS.'));
}, credentials: false }));
app.use(express.json({ limit: '1mb' }));
app.use(rateLimit({ windowMs: 60_000, limit: 180, standardHeaders: 'draft-8', legacyHeaders: false }));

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

const server = app.listen(env.PORT, () => {
  console.log(`Green Leaf School API listening on http://localhost:${env.PORT}`);
  void syncAcademicCalendar(true).catch(error => console.error('Initial academic calendar sync failed:', error));
});

// Keep the date-derived current academic year/term and year-start promotions
// up to date even when no teacher or administrator is actively using the system.
const calendarSyncTimer = setInterval(() => {
  void syncAcademicCalendar(true).catch(error => console.error('Scheduled academic calendar sync failed:', error));
}, 60_000);
calendarSyncTimer.unref();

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
