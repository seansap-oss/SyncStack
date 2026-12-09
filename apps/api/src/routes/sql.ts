import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { DbClient } from '../db/client.js';
import { projectSchemaName, quoteIdent } from '../utils/identifiers.js';

const sqlBodySchema = z.object({
  query: z.string().min(1).max(50000),
  params: z.array(z.unknown()).optional().default([]),
});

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
