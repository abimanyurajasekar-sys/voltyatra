import dotenv from 'dotenv';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(rootDir, '.env') });

const isTest = process.env.NODE_ENV === 'test';
const rawSecret = process.env.JWT_SECRET;
const jwtSecret =
  rawSecret && rawSecret.trim().length >= 16
    ? rawSecret.trim()
    : crypto.randomBytes(32).toString('hex');

if (!rawSecret && !isTest) {
  // Never log the secret itself — only warn that an ephemeral secret was generated.
  console.warn(
    '[voltyatra] JWT_SECRET not set in .env; generated ephemeral secret for this session. Set JWT_SECRET in .env for persistent sessions.'
  );
}

export const config = {
  rootDir,
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  isTest,
  corsOrigin: process.env.CORS_ORIGIN || '*',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  dbPath: process.env.DB_PATH
    ? (process.env.DB_PATH === ':memory:' ? ':memory:' : path.resolve(rootDir, process.env.DB_PATH))
    : path.join(rootDir, 'data', 'voltyatra.db'),
  uploadDir: process.env.UPLOAD_DIR
    ? path.resolve(rootDir, process.env.UPLOAD_DIR)
    : path.join(rootDir, 'data', 'uploads'),
  maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES || 2 * 1024 * 1024),
  openChargeMapApiKey: process.env.OPENCHARGEMAP_API_KEY || '',
  orsApiKey: process.env.ORS_API_KEY || '',
  osrmBaseUrl: process.env.OSRM_BASE_URL || 'https://router.project-osrm.org',
  useExternalRouting: String(process.env.USE_EXTERNAL_ROUTING || 'false').toLowerCase() === 'true',
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000),
  rateLimitApiMax: Number(process.env.RATE_LIMIT_API_MAX || 120),
  rateLimitPlanMax: Number(process.env.RATE_LIMIT_PLAN_MAX || 60),
  rateLimitAuthMax: Number(process.env.RATE_LIMIT_AUTH_MAX || 20),
  reportCooldownMinutes: Number(process.env.REPORT_COOLDOWN_MINUTES || 10),
  reportHourlyMax: Number(process.env.REPORT_HOURLY_MAX || 10),
};
