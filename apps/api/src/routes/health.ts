import type { FastifyInstance } from 'fastify';
import type { DbClient } from '../db/client.js';
import release from '../../package.json' with { type: 'json' };

export function registerHealthRoutes(app: FastifyInstance, db: DbClient) {
  app.get('/health', async (_request, reply) => {
    await db.query('SELECT 1');
    return reply.send({
      status: 'ok',
      service: 'my-super-base',
      version: release.version,
      build: process.env.STACKWIRE_BUILD_ID || process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || null,
      timestamp: new Date().toISOString(),
    });
  });
}
