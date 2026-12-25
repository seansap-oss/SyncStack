import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import Fastify from 'fastify';
import type { AppConfig } from './config.js';
import { createDbClient, type DbClient } from './db/client.js';
import { runMigrations } from './db/migrations.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { registerAiRoutes } from './routes/ai.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerBackupRoutes } from './routes/backups.js';
import { registerBillingRoutes } from './routes/billing.js';
import { registerDeveloperRoutes } from './routes/developers.js';
import { registerFunctionRoutes } from './routes/functions.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerLogRoutes } from './routes/logs.js';
import { registerMcpAndOpenApiRoutes } from './routes/mcp.js';
import { registerPolicyRoutes } from './routes/policies.js';
import { registerProjectRoutes } from './routes/projects.js';
import { RealtimeHub, registerRealtimeRoutes } from './routes/realtime.js';
import { registerRestRoutes } from './routes/rest.js';
import { registerSqlRoutes } from './routes/sql.js';
import { registerStorageRoutes } from './routes/storage.js';
import { registerStoreRoutes } from './routes/store.js';
import { registerTableRoutes } from './routes/tables.js';

export interface BuildAppOptions {
  config: AppConfig;
  inMemoryDb?: boolean;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions) {
  const { config, inMemoryDb = false, logger = true } = options;

  const db: DbClient = await createDbClient({
    databaseUrl: config.databaseUrl,
    pgliteDataDir: config.pgliteDataDir,
    inMemory: inMemoryDb,
  });

  await runMigrations(db);

  const app = Fastify({ logger, bodyLimit: 10 * 1024 * 1024 });
  const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  await app.register(cors, {
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
  });
  await app.register(websocket);

  // Strict Security Headers
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    reply.header('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    return payload;
  });

  // Sliding-window Rate Limiter (300 req/min general; 20 req/min on auth endpoints)
  const rateLimitMax = Number(process.env.RATE_LIMIT_MAX ?? 300);
  const authRateLimitMax = Number(process.env.AUTH_RATE_LIMIT_MAX ?? 20);
  const ipBuckets = new Map<string, { count: number; resetAt: number }>();
  const authBuckets = new Map<string, { count: number; resetAt: number }>();
  app.addHook('onRequest', async (request, reply) => {
    if (inMemoryDb || rateLimitMax <= 0) return;
    const ip = request.ip ?? 'unknown';
    const now = Date.now();
    const urlPath = request.url.split('?')[0] ?? '';

    const isAuthEndpoint =
      urlPath === '/v1/dev/login' ||
      urlPath === '/v1/dev/signup' ||
      urlPath === '/v1/auth/login' ||
      urlPath === '/v1/auth/signup' ||
      urlPath === '/v1/auth/request-reset' ||
      urlPath === '/v1/auth/reset-password';

    if (isAuthEndpoint && authRateLimitMax > 0) {
      const aBucket = authBuckets.get(ip);
      if (!aBucket || now > aBucket.resetAt) {
        authBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
      } else {
        aBucket.count += 1;
        if (aBucket.count > authRateLimitMax) {
          return reply.code(429).send({ error: 'Too many authentication attempts. Try again in a minute.' });
        }
      }
    }

    const bucket = ipBuckets.get(ip);
    if (!bucket || now > bucket.resetAt) {
      ipBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
      return;
    }
    bucket.count += 1;
    if (bucket.count > rateLimitMax) {
      return reply.code(429).send({ error: 'Rate limit exceeded. Try again shortly.' });
    }
  });

  const auth = createAuthMiddleware(db, config);
  const realtimeHub = new RealtimeHub();

  registerHealthRoutes(app, db);
  registerProjectRoutes(app, db, auth.requireAdminSecret);
  registerDeveloperRoutes(app, db, config);
  registerBillingRoutes(app, db, config);
  registerBackupRoutes(app, db, auth.requireAdminSecret);
  registerAuthRoutes(app, db, config, {
    requireProjectKey: auth.requireProjectKey,
    requireServiceKey: auth.requireServiceKey,
    requireUserJwt: auth.requireUserJwt,
  });
  registerTableRoutes(app, db, auth.requireServiceKey);
  registerPolicyRoutes(app, db, auth.requireServiceKey);
  registerRestRoutes(app, db, auth.requireProjectKey, realtimeHub);
  registerRealtimeRoutes(app, db, realtimeHub, auth.requireProjectKey);
  registerSqlRoutes(app, db, auth.requireServiceKey, config.trustedExecution);
  registerStorageRoutes(app, db, config, {
    requireProjectKey: auth.requireProjectKey,
    requireServiceKey: auth.requireServiceKey,
  });
  registerMcpAndOpenApiRoutes(app, db, auth.requireAdminSecret);
  registerStoreRoutes(app, db, auth.requireAdminSecret);
  registerFunctionRoutes(app, db, {
    requireProjectKey: auth.requireProjectKey,
    requireServiceKey: auth.requireServiceKey,
  }, config.trustedExecution);
  registerAiRoutes(app, db, auth.requireAdminSecret);
  registerLogRoutes(app, db, auth.requireServiceKey);

  app.addHook('onClose', async () => {
    await db.close();
  });

  return { app, db };
}
