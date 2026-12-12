import path from 'node:path';
import { z } from 'zod';

// Toute la config passe par ici : si une variable est invalide, on crashe au
// démarrage plutôt qu'au milieu d'une requête.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  FRONT_DIR: z.string().default('./front'),
  DATABASE_PATH: z.string().default('./data/festivilar.db'),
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
  return Object.freeze({
    env: c.NODE_ENV,
    isProd: c.NODE_ENV === 'production',
    port: c.PORT,
    logLevel: c.LOG_LEVEL,
    frontDir: path.resolve(c.FRONT_DIR),
    databasePath: c.DATABASE_PATH === ':memory:' ? ':memory:' : path.resolve(c.DATABASE_PATH),
  });
}
