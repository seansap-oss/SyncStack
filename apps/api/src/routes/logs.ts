import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { DbClient } from '../db/client.js';

export function registerLogRoutes(
  app: FastifyInstance,
  db: DbClient,
  requireServiceKey: (req: any, rep: any) => Promise<unknown>
) {
  app.addHook('onResponse', async (request, reply) => {
    if (request.url.startsWith('/health') || request.url.startsWith('/v1/logs')) return;
    const projectId = request.project?.id ?? null;
    const durationMs = Math.round(reply.elapsedTime ?? 0);
    db.query(
      `INSERT INTO _msb_logs (id, project_id, method, path, status_code, duration_ms)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [randomUUID(), projectId, request.method, request.url.split('?')[0], reply.statusCode, durationMs]
    ).catch(() => {});
  });

  app.get('/v1/logs', { preHandler: requireServiceKey }, async (request, reply) => {
    const res = await db.query(
      `SELECT id, project_id, method, path, status_code, duration_ms, created_at
       FROM _msb_logs
       WHERE project_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [request.project!.id]
    );
    return reply.send({ logs: res.rows });
  });
}
