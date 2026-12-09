import cors from '@fastify/cors';
import Fastify from 'fastify';
import type { AppConfig } from './config.js';
import { createDbClient, type DbClient } from './db/client.js';
import { runMigrations } from './db/migrations.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerMcpAndOpenApiRoutes } from './routes/mcp.js';
import { registerProjectRoutes } from './routes/projects.js';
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

  const auth = createAuthMiddleware(db, config);

  registerHealthRoutes(app, db);
  registerProjectRoutes(app, db, auth.requireAdminSecret);
  registerAuthRoutes(app, db, config, {
    requireProjectKey: auth.requireProjectKey,
    requireServiceKey: auth.requireServiceKey,
    requireUserJwt: auth.requireUserJwt,
  });
  registerTableRoutes(app, db, auth.requireServiceKey);
  registerRestRoutes(app, db, auth.requireProjectKey);
  registerSqlRoutes(app, db, auth.requireServiceKey);
  registerStorageRoutes(app, db, config, {
    requireProjectKey: auth.requireProjectKey,
    requireServiceKey: auth.requireServiceKey,
  });
  registerMcpAndOpenApiRoutes(app, db, auth.requireAdminSecret);
  registerStoreRoutes(app, db, auth.requireAdminSecret);

  app.addHook('onClose', async () => {
    await db.close();
  });

  return { app, db };
}
