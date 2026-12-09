import type { FastifyInstance } from 'fastify';
import type { DbClient } from '../db/client.js';
import { projectSchemaName, quoteIdent } from '../utils/identifiers.js';

const RESERVED_QUERY_PARAMS = new Set(['select', 'order', 'limit', 'offset']);

interface WhereClauseResult {
  sql: string;
  params: unknown[];
  hasFilters: boolean;
}

function parseFilterValue(raw: string): unknown {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw !== '' && !Number.isNaN(Number(raw)) && /^-?\d+(\.\d+)?$/.test(raw)) {
    return Number(raw);
  }
  return raw;
}

function buildWhereClause(
  query: Record<string, unknown>,
  startParamIndex = 1
): WhereClauseResult {
  const conditions: string[] = [];
  const params: unknown[] = [];
  let idx = startParamIndex;

  for (const [key, rawValue] of Object.entries(query)) {
    if (RESERVED_QUERY_PARAMS.has(key) || rawValue === undefined) continue;
    const colIdent = quoteIdent(key, 'filter column');
    const expr = String(rawValue);

    const dotIndex = expr.indexOf('.');
    if (dotIndex === -1) {
      conditions.push(`${colIdent} = $${idx++}`);
      params.push(parseFilterValue(expr));
      continue;
    }

    const op = expr.slice(0, dotIndex);
    const val = expr.slice(dotIndex + 1);

    switch (op) {
      case 'eq':
        conditions.push(`${colIdent} = $${idx++}`);
        params.push(parseFilterValue(val));
        break;
      case 'neq':
        conditions.push(`${colIdent} != $${idx++}`);
        params.push(parseFilterValue(val));
        break;
      case 'gt':
        conditions.push(`${colIdent} > $${idx++}`);
        params.push(parseFilterValue(val));
        break;
      case 'gte':
        conditions.push(`${colIdent} >= $${idx++}`);
        params.push(parseFilterValue(val));
        break;
      case 'lt':
        conditions.push(`${colIdent} < $${idx++}`);
        params.push(parseFilterValue(val));
        break;
      case 'lte':
        conditions.push(`${colIdent} <= $${idx++}`);
        params.push(parseFilterValue(val));
        break;
      case 'like':
        conditions.push(`${colIdent} LIKE $${idx++}`);
        params.push(val);
        break;
      case 'ilike':
        conditions.push(`${colIdent} ILIKE $${idx++}`);
        params.push(val);
        break;
      case 'is':
        if (val === 'null') conditions.push(`${colIdent} IS NULL`);
        else if (val === 'true') conditions.push(`${colIdent} IS TRUE`);
        else if (val === 'false') conditions.push(`${colIdent} IS FALSE`);
        else throw new Error(`Unsupported "is" filter value: ${val}`);
        break;
      case 'in': {
        const inner = val.startsWith('(') && val.endsWith(')') ? val.slice(1, -1) : val;
        const items = inner
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map(parseFilterValue);
        if (items.length === 0) {
          conditions.push('FALSE');
        } else {
          const placeholders = items.map(() => `$${idx++}`).join(', ');
          conditions.push(`${colIdent} IN (${placeholders})`);
          params.push(...items);
        }
        break;
      }
      default:
        throw new Error(`Unsupported filter operator "${op}" on column "${key}"`);
    }
  }

  return {
    sql: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
    hasFilters: conditions.length > 0,
  };
}

function serializeValue(val: unknown): unknown {
  if (val !== null && typeof val === 'object' && !(val instanceof Date)) {
    return JSON.stringify(val);
  }
  return val;
}

export function registerRestRoutes(
  app: FastifyInstance,
  db: DbClient,
  requireProjectKey: (req: any, rep: any) => Promise<unknown>
) {
  async function ensureTableExists(projectId: string, tableName: string): Promise<boolean> {
    const res = await db.query(
      `SELECT 1 FROM _msb_tables WHERE project_id = $1 AND name = $2 LIMIT 1`,
      [projectId, tableName]
    );
    return res.rows.length > 0;
  }

  app.get(
    '/v1/rest/:table',
    { preHandler: requireProjectKey },
    async (request, reply) => {
      const { table } = request.params as { table: string };
      const query = (request.query ?? {}) as Record<string, unknown>;
      const projectId = request.project!.id;

      let tableIdent: string;
      try {
        tableIdent = quoteIdent(table, 'table name');
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      if (!(await ensureTableExists(projectId, table))) {
        return reply.code(404).send({ error: `Table "${table}" not found` });
      }

      const schemaIdent = quoteIdent(projectSchemaName(projectId), 'schema');

      let selectSql = '*';
      if (typeof query.select === 'string' && query.select.trim() !== '' && query.select !== '*') {
        try {
          selectSql = query.select
            .split(',')
            .map((c) => quoteIdent(c.trim(), 'select column'))
            .join(', ');
        } catch (err: any) {
          return reply.code(400).send({ error: err.message });
        }
      }

      let orderSql = '';
      if (typeof query.order === 'string' && query.order.trim() !== '') {
        const [col, dir = 'asc'] = query.order.trim().split('.');
        try {
          const colIdent = quoteIdent(col, 'order column');
          const direction = dir.toLowerCase() === 'desc' ? 'DESC' : 'ASC';
          orderSql = `ORDER BY ${colIdent} ${direction}`;
        } catch (err: any) {
          return reply.code(400).send({ error: err.message });
        }
      }

      const limit = Math.min(Math.max(Number(query.limit ?? 50) || 50, 1), 1000);
      const offset = Math.max(Number(query.offset ?? 0) || 0, 0);

      let where: WhereClauseResult;
      try {
        where = buildWhereClause(query, 1);
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      const sql = `SELECT ${selectSql} FROM ${schemaIdent}.${tableIdent} ${where.sql} ${orderSql} LIMIT ${limit} OFFSET ${offset}`;
      const res = await db.query(sql, where.params);
      return reply.send({ data: res.rows, count: res.rows.length });
    }
  );

  app.post(
    '/v1/rest/:table',
    { preHandler: requireProjectKey },
    async (request, reply) => {
      const { table } = request.params as { table: string };
      const projectId = request.project!.id;

      let tableIdent: string;
      try {
        tableIdent = quoteIdent(table, 'table name');
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      if (!(await ensureTableExists(projectId, table))) {
        return reply.code(404).send({ error: `Table "${table}" not found` });
      }

      const body = request.body;
      const rowsInput = Array.isArray(body) ? body : [body];
      if (
        rowsInput.length === 0 ||
        rowsInput.some((r) => !r || typeof r !== 'object' || Array.isArray(r))
      ) {
        return reply.code(400).send({ error: 'Request body must be a JSON object or non-empty array of objects' });
      }

      const columns = Object.keys(rowsInput[0] as Record<string, unknown>);
      if (columns.length === 0) {
        return reply.code(400).send({ error: 'Insert object must have at least one column' });
      }

      let colIdents: string[];
      try {
        colIdents = columns.map((c) => quoteIdent(c, 'column name'));
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      const params: unknown[] = [];
      let idx = 1;
      const valueTuples = rowsInput.map((row) => {
        const record = row as Record<string, unknown>;
        const placeholders = columns.map((c) => {
          params.push(serializeValue(record[c] ?? null));
          return `$${idx++}`;
        });
        return `(${placeholders.join(', ')})`;
      });

      const schemaIdent = quoteIdent(projectSchemaName(projectId), 'schema');
      const sql = `INSERT INTO ${schemaIdent}.${tableIdent} (${colIdents.join(', ')}) VALUES ${valueTuples.join(', ')} RETURNING *`;

      try {
        const res = await db.query(sql, params);
        return reply.code(201).send({ data: res.rows });
      } catch (err: any) {
        if (err?.code === '42703') {
          return reply.code(400).send({ error: `Unknown column in insert payload: ${err.message}` });
        }
        if (err?.code === '23505') {
          return reply.code(409).send({ error: `Unique constraint violation: ${err.detail ?? err.message}` });
        }
        if (err?.code === '23502') {
          return reply.code(400).send({ error: `Missing required (NOT NULL) column: ${err.column ?? err.message}` });
        }
        throw err;
      }
    }
  );

  app.patch(
    '/v1/rest/:table',
    { preHandler: requireProjectKey },
    async (request, reply) => {
      const { table } = request.params as { table: string };
      const query = (request.query ?? {}) as Record<string, unknown>;
      const projectId = request.project!.id;

      let tableIdent: string;
      try {
        tableIdent = quoteIdent(table, 'table name');
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      if (!(await ensureTableExists(projectId, table))) {
        return reply.code(404).send({ error: `Table "${table}" not found` });
      }

      const body = request.body as Record<string, unknown> | undefined;
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length === 0) {
        return reply.code(400).send({ error: 'PATCH body must be a non-empty JSON object' });
      }

      const updateCols = Object.keys(body);
      const setClauses: string[] = [];
      const params: unknown[] = [];
      let idx = 1;

      try {
        for (const col of updateCols) {
          const colIdent = quoteIdent(col, 'column name');
          setClauses.push(`${colIdent} = $${idx++}`);
          params.push(serializeValue(body[col]));
        }
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      let where: WhereClauseResult;
      try {
        where = buildWhereClause(query, idx);
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      if (!where.hasFilters) {
        return reply.code(400).send({ error: 'PATCH requires at least one query filter (e.g. ?id=eq.<uuid>)' });
      }

      const schemaIdent = quoteIdent(projectSchemaName(projectId), 'schema');
      const sql = `UPDATE ${schemaIdent}.${tableIdent} SET ${setClauses.join(', ')} ${where.sql} RETURNING *`;
      const res = await db.query(sql, [...params, ...where.params]);
      return reply.send({ data: res.rows });
    }
  );

  app.delete(
    '/v1/rest/:table',
    { preHandler: requireProjectKey },
    async (request, reply) => {
      const { table } = request.params as { table: string };
      const query = (request.query ?? {}) as Record<string, unknown>;
      const projectId = request.project!.id;

      let tableIdent: string;
      try {
        tableIdent = quoteIdent(table, 'table name');
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      if (!(await ensureTableExists(projectId, table))) {
        return reply.code(404).send({ error: `Table "${table}" not found` });
      }

      let where: WhereClauseResult;
      try {
        where = buildWhereClause(query, 1);
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      if (!where.hasFilters) {
        return reply.code(400).send({ error: 'DELETE requires at least one query filter (e.g. ?id=eq.<uuid>)' });
      }

      const schemaIdent = quoteIdent(projectSchemaName(projectId), 'schema');
      const sql = `DELETE FROM ${schemaIdent}.${tableIdent} ${where.sql} RETURNING *`;
      const res = await db.query(sql, where.params);
      return reply.send({ data: res.rows });
    }
  );
}
