import { randomUUID } from 'node:crypto';
import vm from 'node:vm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { DbClient } from '../db/client.js';
import { assertValidIdentifier, projectSchemaName, quoteIdent } from '../utils/identifiers.js';
import { checkFunctionQuota } from '../utils/quotas.js';

const deployFunctionSchema = z.object({
  slug: z.string().min(2).max(63).regex(/^[a-z0-9-]+$/),
  description: z.string().max(300).optional().default(''),
  code: z.string().min(5).max(50000),
  isActive: z.boolean().optional().default(true),
});

export function registerFunctionRoutes(
  app: FastifyInstance,
  db: DbClient,
  middleware: {
    requireProjectKey: (req: any, rep: any) => Promise<unknown>;
    requireServiceKey: (req: any, rep: any) => Promise<unknown>;
  }
) {
  app.post(
    '/v1/functions',
    { preHandler: middleware.requireServiceKey },
    async (request, reply) => {
      const parsed = deployFunctionSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
      }

      const quotaErr = await checkFunctionQuota(
        db,
        request.project!.id,
        request.project!.plan_tier
      );
      if (quotaErr) {
        return reply.code(402).send({ error: quotaErr });
      }
      const id = randomUUID();
      const d = parsed.data;
      const res = await db.query(
        `INSERT INTO _msb_functions (id, project_id, slug, description, code, is_active)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (project_id, slug)
         DO UPDATE SET description = EXCLUDED.description, code = EXCLUDED.code, is_active = EXCLUDED.is_active
         RETURNING id, slug, description, code, is_active, created_at`,
        [id, request.project!.id, d.slug, d.description, d.code, d.isActive]
      );
      return reply.code(201).send({ fn: res.rows[0] });
    }
  );

  app.get(
    '/v1/functions',
    { preHandler: middleware.requireServiceKey },
    async (request, reply) => {
      const res = await db.query(
        `SELECT id, slug, description, code, is_active, created_at
         FROM _msb_functions
         WHERE project_id = $1
         ORDER BY created_at DESC`,
        [request.project!.id]
      );
      return reply.send({ functions: res.rows });
    }
  );

  app.delete(
    '/v1/functions/:slug',
    { preHandler: middleware.requireServiceKey },
    async (request, reply) => {
      const { slug } = request.params as { slug: string };
      await db.query(`DELETE FROM _msb_functions WHERE project_id = $1 AND slug = $2`, [
        request.project!.id,
        slug,
      ]);
      return reply.send({ deleted: slug });
    }
  );

  app.post(
    '/v1/functions/:slug/invoke',
    { preHandler: middleware.requireProjectKey },
    async (request, reply) => {
      const { slug } = request.params as { slug: string };
      try {
        assertValidIdentifier(slug.replace(/-/g, '_'), 'function slug');
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      const fnRes = await db.query<{ code: string; is_active: boolean }>(
        `SELECT code, is_active FROM _msb_functions
         WHERE project_id = $1 AND slug = $2 LIMIT 1`,
        [request.project!.id, slug]
      );
      const fnRow = fnRes.rows[0];
      if (!fnRow || !fnRow.is_active) {
        return reply.code(404).send({ error: `Function "${slug}" not found or inactive` });
      }

      const schemaIdent = quoteIdent(projectSchemaName(request.project!.id), 'schema');

      const sandbox = {
        input: request.body ?? {},
        user: request.authUser ?? null,
        keyRole: request.keyRole,
        sql: async (query: string, params: unknown[] = []) => {
          await db.exec(`SET search_path TO ${schemaIdent}, public`);
          try {
            const r = await db.query(query, params);
            return r.rows;
          } finally {
            await db.exec(`SET search_path TO public`).catch(() => {});
          }
        },
        JSON,
        Math,
        Date,
      };

      try {
        const wrapped = `(async () => { ${fnRow.code} })()`;
        const script = new vm.Script(wrapped);
        const context = vm.createContext(sandbox);
        const resultPromise = script.runInContext(context, { timeout: 3000 }) as Promise<unknown>;
        const result = await Promise.race([
          resultPromise,
          new Promise((_, reject) => setTimeout(() => reject(new Error('Function timed out (3s)')), 3000)),
        ]);
        return reply.send({ result });
      } catch (err: any) {
        return reply.code(500).send({ error: err?.message ?? 'Function execution error' });
      }
    }
  );
}
