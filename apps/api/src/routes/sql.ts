import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { DbClient } from '../db/client.js';
import { projectSchemaName, quoteIdent } from '../utils/identifiers.js';

const sqlBodySchema = z.object({
  query: z.string().min(1).max(50000),
  params: z.array(z.unknown()).optional().default([]),
});

const BLOCKED_SQL_PATTERNS = [
  /_msb_projects/i,
  /_msb_developers/i,
  /_msb_site_settings/i,
  /_msb_orders/i,
  /_msb_auth_tokens/i,
  /\bproj_[a-f0-9]+\b/i,
];

export function registerSqlRoutes(
  app: FastifyInstance,
  db: DbClient,
  requireServiceKey: (req: any, rep: any) => Promise<unknown>
) {
  app.post(
    '/v1/sql',
    { preHandler: requireServiceKey },
    async (request, reply) => {
      const parsed = sqlBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
      }

      if (BLOCKED_SQL_PATTERNS.some((rx) => rx.test(parsed.data.query))) {
        return reply.code(403).send({
          error: 'Forbidden: SQL queries cannot access platform system tables or other project schemas',
        });
      }

      const schemaIdent = quoteIdent(projectSchemaName(request.project!.id), 'schema');

      try {
        await db.exec(`SET search_path TO ${schemaIdent}, public`);
        const result = await db.query(parsed.data.query, parsed.data.params);
        return reply.send({
          rows: result.rows,
          rowCount: result.rowCount,
        });
      } catch (err: any) {
        return reply.code(400).send({
          error: err?.message ?? 'SQL execution failed',
          code: err?.code,
        });
      } finally {
        await db.exec(`SET search_path TO public`).catch(() => {});
      }
    }
  );
}
