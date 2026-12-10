import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import Fastify from 'fastify';
import type { AppConfig } from './config.js';
import { createDbClient, type DbClient } from './db/client.js';
import { runMigrations } from './db/migrations.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { registerAiRoutes } from './routes/ai.js';
import { registerAuthRoutes } from './routes/auth.js';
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

  const app = Fastify({ logger });
  await app.register(cors, { origin: true });
  await app.register(websocket);

  const auth = createAuthMiddleware(db, config);
  const realtimeHub = new RealtimeHub();

  registerHealthRoutes(app, db);
  registerProjectRoutes(app, db, auth.requireAdminSecret);
  registerAuthRoutes(app, db, config, {
    requireProjectKey: auth.requireProjectKey,
    requireServiceKey: auth.requireServiceKey,
    requireUserJwt: auth.requireUserJwt,
  });
  registerTableRoutes(app, db, auth.requireServiceKey);
  registerPolicyRoutes(app, db, auth.requireServiceKey);
  registerRestRoutes(app, db, auth.requireProjectKey, realtimeHub);
  registerRealtimeRoutes(app, db, realtimeHub);
  registerSqlRoutes(app, db, auth.requireServiceKey);
  registerStorageRoutes(app, db, config, {
    requireProjectKey: auth.requireProjectKey,
    requireServiceKey: auth.requireServiceKey,
  });
  registerMcpAndOpenApiRoutes(app, db, auth.requireAdminSecret);
  registerStoreRoutes(app, db, auth.requireAdminSecret);
  registerFunctionRoutes(app, db, {
    requireProjectKey: auth.requireProjectKey,
    requireServiceKey: auth.requireServiceKey,
  });
  registerAiRoutes(app, db, auth.requireAdminSecret);
  registerLogRoutes(app, db, auth.requireServiceKey);

  app.addHook('onClose', async () => {
    await db.close();
  });

  return { app, db };
}
