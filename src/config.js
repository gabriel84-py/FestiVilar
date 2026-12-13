import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';

// Variables vides ("FOO=") considérées comme absentes
const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');

// Toute la config passe par ici : si une variable est invalide, on crashe au
// démarrage plutôt qu'au milieu d'une requête.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: optionalString, // ex. 127.0.0.1 derrière un reverse proxy ; vide = toutes les interfaces
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  PUBLIC_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),
  FRONT_DIR: z.string().default('./front'),
  DATABASE_PATH: z.string().default('./data/festivilar.db'),
  MEDIA_DIR: optionalString, // par défaut : dossier media/ à côté de la base

  HELLOASSO_API_URL: z.url({ protocol: /^https$/ }).default('https://api.helloasso-sandbox.com'),
  HELLOASSO_CLIENT_ID: optionalString,
  HELLOASSO_CLIENT_SECRET: optionalString,
  HELLOASSO_ORG_SLUG: optionalString,
  HELLOASSO_WEBHOOK_SECRET: optionalString.refine((v) => !v || v.length >= 32, {
    message: 'doit faire au moins 32 caractères',
  }),
  SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(0).max(1440).default(15), // 0 = désactivé

  ADMIN_USERNAME: z.string().trim().min(1).default('admin'),
  ADMIN_PASSWORD_HASH: optionalString.refine((v) => !v || v.startsWith('$argon2'), {
    message: 'doit être un hash argon2 (npm run hash-password)',
  }),
  ADMIN_SESSION_HOURS: z.coerce.number().min(1).max(72).default(8),

  PUBLIC_STATS: bool,
  WEBHOOK_LOG_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
});

export function loadConfig(env = process.env) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Configuration invalide :\n${details}`);
  }
  const c = parsed.data;
  const apiUrl = c.HELLOASSO_API_URL.replace(/\/+$/, '');
  const isSandbox = new URL(apiUrl).hostname.includes('sandbox');

  return Object.freeze({
    env: c.NODE_ENV,
    isProd: c.NODE_ENV === 'production',
    port: c.PORT,
    host: c.HOST,
    logLevel: c.LOG_LEVEL,
    publicOrigin: new URL(c.PUBLIC_URL).origin,
    frontDir: path.resolve(c.FRONT_DIR),
    databasePath: c.DATABASE_PATH === ':memory:' ? ':memory:' : path.resolve(c.DATABASE_PATH),
    mediaDir: c.MEDIA_DIR
      ? path.resolve(c.MEDIA_DIR)
      : c.DATABASE_PATH === ':memory:'
        ? path.join(os.tmpdir(), `festivilar-media-${process.pid}`)
        : path.join(path.dirname(path.resolve(c.DATABASE_PATH)), 'media'),
    helloasso: Object.freeze({
      apiUrl,
      webUrl: isSandbox ? 'https://www.helloasso-sandbox.com' : 'https://www.helloasso.com',
      isSandbox,
      clientId: c.HELLOASSO_CLIENT_ID,
      clientSecret: c.HELLOASSO_CLIENT_SECRET,
      orgSlug: c.HELLOASSO_ORG_SLUG,
      webhookSecret: c.HELLOASSO_WEBHOOK_SECRET,
      enabled: Boolean(c.HELLOASSO_CLIENT_ID && c.HELLOASSO_CLIENT_SECRET && c.HELLOASSO_ORG_SLUG),
    }),
    syncIntervalMinutes: c.SYNC_INTERVAL_MINUTES,
    admin: Object.freeze({
      username: c.ADMIN_USERNAME,
      passwordHash: c.ADMIN_PASSWORD_HASH,
      sessionHours: c.ADMIN_SESSION_HOURS,
      enabled: Boolean(c.ADMIN_PASSWORD_HASH),
    }),
    publicStats: c.PUBLIC_STATS,
    webhookLogRetentionDays: c.WEBHOOK_LOG_RETENTION_DAYS,
  });
}
