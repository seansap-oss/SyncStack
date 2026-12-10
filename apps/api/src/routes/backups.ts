import type { FastifyInstance } from 'fastify';
import type { DbClient } from '../db/client.js';
import { projectSchemaName, quoteIdent } from '../utils/identifiers.js';

export function registerBackupRoutes(
  app: FastifyInstance,
  db: DbClient,
  requireAdminSecret: (req: any, rep: any) => Promise<unknown>
) {
  app.get(
    '/v1/platform/projects/:id/export',
    { preHandler: requireAdminSecret },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const projRes = await db.query(
        `SELECT id, name, slug, plan_tier, never_pauses, single_device_auth, created_at
         FROM _msb_projects WHERE id = $1 LIMIT 1`,
        [id]
      );
      if (!projRes.rows[0]) {
        return reply.code(404).send({ error: 'Project not found' });
      }

      const tablesRes = await db.query<{ name: string; schema_def: unknown }>(
        `SELECT name, schema_def FROM _msb_tables WHERE project_id = $1`,
        [id]
      );
      const policiesRes = await db.query(
        `SELECT table_name, select_rule, insert_rule, update_rule, delete_rule, owner_column
         FROM _msb_policies WHERE project_id = $1`,
        [id]
      );
      const functionsRes = await db.query(
        `SELECT slug, description, code, is_active FROM _msb_functions WHERE project_id = $1`,
        [id]
      );

      const schemaIdent = quoteIdent(projectSchemaName(id), 'schema');
      const data: Record<string, unknown[]> = {};
      for (const t of tablesRes.rows) {
        const tableIdent = quoteIdent(t.name, 'table name');
        const rowsRes = await db.query(`SELECT * FROM ${schemaIdent}.${tableIdent}`);
        data[t.name] = rowsRes.rows;
      }

      return reply.send({
        exportedAt: new Date().toISOString(),
        project: projRes.rows[0],
        tables: tablesRes.rows,
        policies: policiesRes.rows,
        functions: functionsRes.rows,
        data,
      });
    }
  );
}
