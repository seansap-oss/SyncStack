import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { DbClient } from '../db/client.js';
import { assertValidIdentifier } from '../utils/identifiers.js';

export type AccessRule = 'public' | 'authenticated' | 'owner' | 'service_only';

export interface TablePolicy {
  selectRule: AccessRule;
  insertRule: AccessRule;
  updateRule: AccessRule;
  deleteRule: AccessRule;
  ownerColumn: string;
}

const ruleEnum = z.enum(['public', 'authenticated', 'owner', 'service_only']);

const updatePolicySchema = z.object({
  selectRule: ruleEnum.default('public'),
  insertRule: ruleEnum.default('public'),
  updateRule: ruleEnum.default('public'),
  deleteRule: ruleEnum.default('public'),
  ownerColumn: z.string().min(1).max(63).default('user_id'),
});

export async function getTablePolicy(
  db: DbClient,
  projectId: string,
  tableName: string
): Promise<TablePolicy> {
  const res = await db.query<{
    select_rule: AccessRule;
    insert_rule: AccessRule;
    update_rule: AccessRule;
    delete_rule: AccessRule;
    owner_column: string;
  }>(
    `SELECT select_rule, insert_rule, update_rule, delete_rule, owner_column
     FROM _msb_policies
     WHERE project_id = $1 AND table_name = $2
     LIMIT 1`,
    [projectId, tableName]
  );

  if (!res.rows[0]) {
    return {
      selectRule: 'public',
      insertRule: 'public',
      updateRule: 'public',
      deleteRule: 'public',
      ownerColumn: 'user_id',
    };
  }

  const r = res.rows[0];
  return {
    selectRule: r.select_rule,
    insertRule: r.insert_rule,
    updateRule: r.update_rule,
    deleteRule: r.delete_rule,
    ownerColumn: r.owner_column,
  };
}

export function registerPolicyRoutes(
  app: FastifyInstance,
  db: DbClient,
  requireServiceKey: (req: any, rep: any) => Promise<unknown>
) {
  app.get(
    '/v1/policies',
    { preHandler: requireServiceKey },
    async (request, reply) => {
      const res = await db.query<{
        table_name: string;
        select_rule: AccessRule;
        insert_rule: AccessRule;
        update_rule: AccessRule;
        delete_rule: AccessRule;
        owner_column: string;
      }>(
        `SELECT table_name, select_rule, insert_rule, update_rule, delete_rule, owner_column
         FROM _msb_policies
         WHERE project_id = $1
         ORDER BY table_name ASC`,
        [request.project!.id]
      );
      return reply.send({
        policies: res.rows.map((r) => ({
          table: r.table_name,
          selectRule: r.select_rule,
          insertRule: r.insert_rule,
          updateRule: r.update_rule,
          deleteRule: r.delete_rule,
          ownerColumn: r.owner_column,
        })),
      });
    }
  );

  app.get(
    '/v1/policies/:table',
    { preHandler: requireServiceKey },
    async (request, reply) => {
      const { table } = request.params as { table: string };
      const policy = await getTablePolicy(db, request.project!.id, table);
      return reply.send({ table, policy });
    }
  );

  app.put(
    '/v1/policies/:table',
    { preHandler: requireServiceKey },
    async (request, reply) => {
      const { table } = request.params as { table: string };
      const parsed = updatePolicySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
      }

      try {
        assertValidIdentifier(table, 'table name');
        assertValidIdentifier(parsed.data.ownerColumn, 'owner column');
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      const id = randomUUID();
      const d = parsed.data;
      await db.query(
        `INSERT INTO _msb_policies
          (id, project_id, table_name, select_rule, insert_rule, update_rule, delete_rule, owner_column)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (project_id, table_name)
         DO UPDATE SET
           select_rule = EXCLUDED.select_rule,
           insert_rule = EXCLUDED.insert_rule,
           update_rule = EXCLUDED.update_rule,
           delete_rule = EXCLUDED.delete_rule,
           owner_column = EXCLUDED.owner_column`,
        [id, request.project!.id, table, d.selectRule, d.insertRule, d.updateRule, d.deleteRule, d.ownerColumn]
      );

      return reply.send({ table, policy: d });
    }
  );
}
