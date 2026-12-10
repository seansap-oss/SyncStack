import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { DbClient } from '../db/client.js';
import { projectSchemaName, quoteIdent } from '../utils/identifiers.js';
import { checkTableQuota } from '../utils/quotas.js';

const COLUMN_TYPE_MAP = {
  text: 'TEXT',
  integer: 'INTEGER',
  bigint: 'BIGINT',
  numeric: 'NUMERIC',
  boolean: 'BOOLEAN',
  timestamp: 'TIMESTAMPTZ',
  timestamptz: 'TIMESTAMPTZ',
  jsonb: 'JSONB',
  uuid: 'UUID',
} as const;

const columnSchema = z.object({
  name: z.string().min(1).max(63),
  type: z.enum([
    'text',
    'integer',
    'bigint',
    'numeric',
    'boolean',
    'timestamp',
    'timestamptz',
    'jsonb',
    'uuid',
  ]),
  nullable: z.boolean().optional().default(true),
  unique: z.boolean().optional().default(false),
  references: z
    .object({
      table: z.string().min(1).max(63),
      column: z.string().min(1).max(63).optional().default('id'),
      onDelete: z.enum(['CASCADE', 'SET NULL', 'RESTRICT']).optional().default('CASCADE'),
    })
    .optional(),
});

const createTableSchema = z.object({
  name: z.string().min(1).max(63),
  columns: z.array(columnSchema).min(1).max(100),
});

export function registerTableRoutes(
  app: FastifyInstance,
  db: DbClient,
  requireServiceKey: (req: any, rep: any) => Promise<unknown>
) {
  app.post(
    '/v1/tables',
    { preHandler: requireServiceKey },
    async (request, reply) => {
      const parsed = createTableSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
      }

      const projectId = request.project!.id;
      const quotaErr = await checkTableQuota(db, projectId, request.project!.plan_tier);
      if (quotaErr) {
        return reply.code(402).send({ error: quotaErr });
      }
      const schemaIdent = quoteIdent(projectSchemaName(projectId), 'schema');

      let tableIdent: string;
      const colDefs: string[] = [];
      const seenCols = new Set<string>();

      try {
        tableIdent = quoteIdent(parsed.data.name, 'table name');

        // Always include id, created_at, updated_at unless user explicitly defines them
        for (const col of parsed.data.columns) {
          const colIdent = quoteIdent(col.name, 'column name');
          if (seenCols.has(col.name)) {
            return reply.code(400).send({ error: `Duplicate column "${col.name}"` });
          }
          seenCols.add(col.name);

          const pgType = COLUMN_TYPE_MAP[col.type];
          const nullSql = col.nullable ? '' : ' NOT NULL';
          const uniqueSql = col.unique ? ' UNIQUE' : '';
          let refSql = '';
          if (col.references) {
            const refTableIdent = quoteIdent(col.references.table, 'referenced table');
            const refColIdent = quoteIdent(col.references.column, 'referenced column');
            refSql = ` REFERENCES ${schemaIdent}.${refTableIdent}(${refColIdent}) ON DELETE ${col.references.onDelete}`;
          }
          colDefs.push(`${colIdent} ${pgType}${nullSql}${uniqueSql}${refSql}`);
        }
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      const systemCols: string[] = [];
      if (!seenCols.has('id')) {
        systemCols.push(`"id" UUID PRIMARY KEY DEFAULT gen_random_uuid()`);
      }
      if (!seenCols.has('created_at')) {
        systemCols.push(`"created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()`);
      }
      if (!seenCols.has('updated_at')) {
        systemCols.push(`"updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()`);
      }

      const fullCols = [...systemCols, ...colDefs].join(',\n  ');
      const ddl = `CREATE TABLE ${schemaIdent}.${tableIdent} (\n  ${fullCols}\n);`;

      try {
        await db.exec(ddl);
        const tableId = randomUUID();
        await db.query(
          `INSERT INTO _msb_tables (id, project_id, name, schema_def)
           VALUES ($1, $2, $3, $4::jsonb)`,
          [tableId, projectId, parsed.data.name, JSON.stringify(parsed.data.columns)]
        );
        return reply.code(201).send({
          table: {
            id: tableId,
            name: parsed.data.name,
            columns: parsed.data.columns,
          },
        });
      } catch (err: any) {
        if (err?.code === '42P07' || err?.code === '23505') {
          return reply.code(409).send({ error: `Table "${parsed.data.name}" already exists` });
        }
        throw err;
      }
    }
  );

  app.get(
    '/v1/tables',
    { preHandler: requireServiceKey },
    async (request, reply) => {
      const res = await db.query<{
        id: string;
        name: string;
        schema_def: unknown;
        created_at: string;
      }>(
        `SELECT id, name, schema_def, created_at
         FROM _msb_tables
         WHERE project_id = $1
         ORDER BY created_at ASC`,
        [request.project!.id]
      );
      return reply.send({
        tables: res.rows.map((r) => ({
          id: r.id,
          name: r.name,
          columns: r.schema_def,
          createdAt: r.created_at,
        })),
      });
    }
  );

  app.delete(
    '/v1/tables/:table',
    { preHandler: requireServiceKey },
    async (request, reply) => {
      const { table } = request.params as { table: string };
      let tableIdent: string;
      try {
        tableIdent = quoteIdent(table, 'table name');
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      const projectId = request.project!.id;
      const quotaErr = await checkTableQuota(db, projectId, request.project!.plan_tier);
      if (quotaErr) {
        return reply.code(402).send({ error: quotaErr });
      }
      const schemaIdent = quoteIdent(projectSchemaName(projectId), 'schema');

      const existing = await db.query(
        `DELETE FROM _msb_tables WHERE project_id = $1 AND name = $2 RETURNING id`,
        [projectId, table]
      );
      if (existing.rows.length === 0) {
        return reply.code(404).send({ error: `Table "${table}" not found` });
      }

      await db.exec(`DROP TABLE IF EXISTS ${schemaIdent}.${tableIdent}`);
      return reply.send({ deleted: table });
    }
  );
}
