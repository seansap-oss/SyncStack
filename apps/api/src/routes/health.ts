import type { FastifyInstance } from 'fastify';
import type { DbClient } from '../db/client.js';

export function registerHealthRoutes(app: FastifyInstance, db: DbClient) {
  app.get('/health', async (_request, reply) => {
    await db.query('SELECT 1');
    return reply.send({
      status: 'ok',
      service: 'my-super-base',
      timestamp: new Date().toISOString(),
    });
  });
}
