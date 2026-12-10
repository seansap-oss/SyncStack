import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { DbClient } from '../db/client.js';
import { projectSchemaName, quoteIdent } from '../utils/identifiers.js';
import { getTablePolicy, type AccessRule } from './policies.js';
import type { RealtimeHub } from './realtime.js';

const RESERVED_QUERY_PARAMS = new Set([
  'select',
  'order',
  'limit',
  'offset',
  'count',
  'on_conflict',
  'include',
]);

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
  startParamIndex = 1,
  extraCondition?: { sql: string; param: unknown }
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

  const userFiltersExist = conditions.length > 0;
  if (extraCondition) {
    conditions.push(`${extraCondition.sql} = $${idx++}`);
    params.push(extraCondition.param);
  }

  return {
    sql: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
    hasFilters: userFiltersExist,
  };
}

function serializeValue(val: unknown): unknown {
  if (val !== null && typeof val === 'object' && !(val instanceof Date)) {
    return JSON.stringify(val);
  }
  return val;
}

function checkRuleAccess(
  rule: AccessRule,
  request: FastifyRequest,
  reply: FastifyReply
): boolean {
  if (request.keyRole === 'service') return true;
  if (rule === 'service_only') {
    reply.code(403).send({ error: 'Forbidden: table policy requires service_role key' });
    return false;
  }
  if ((rule === 'authenticated' || rule === 'owner') && !request.authUser) {
    reply.code(401).send({ error: 'Unauthorized: table policy requires user access token' });
    return false;
  }
  return true;
}

export function registerRestRoutes(
  app: FastifyInstance,
  db: DbClient,
  requireProjectKey: (req: any, rep: any) => Promise<unknown>,
  hub?: RealtimeHub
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

      const policy = await getTablePolicy(db, projectId, table);
      if (!checkRuleAccess(policy.selectRule, request, reply)) return;

      const ownerFilter =
        request.keyRole !== 'service' && policy.selectRule === 'owner'
          ? { sql: quoteIdent(policy.ownerColumn, 'owner column'), param: request.authUser!.id }
          : undefined;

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
        where = buildWhereClause(query, 1, ownerFilter);
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      const sql = `SELECT ${selectSql} FROM ${schemaIdent}.${tableIdent} ${where.sql} ${orderSql} LIMIT ${limit} OFFSET ${offset}`;
      const res = await db.query<Record<string, unknown>>(sql, where.params);

      // Optional nested relational joins: ?include=child_table1,child_table2
      if (typeof query.include === 'string' && query.include.trim() !== '' && res.rows.length > 0) {
        const parentIds = res.rows.map((r) => r.id).filter(Boolean);
        const childTables = query.include
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);

        for (const child of childTables) {
          let childIdent: string;
          try {
            childIdent = quoteIdent(child, 'include table');
          } catch (err: any) {
            return reply.code(400).send({ error: err.message });
          }

          const metaRes = await db.query<{
            schema_def: Array<{ name: string; references?: { table: string; column?: string } }>;
          }>(
            `SELECT schema_def FROM _msb_tables WHERE project_id = $1 AND name = $2 LIMIT 1`,
            [projectId, child]
          );
          if (!metaRes.rows[0]) continue;

          const childPolicy = await getTablePolicy(db, projectId, child);
          if (request.keyRole !== 'service' && childPolicy.selectRule === 'service_only') continue;

          const fkCol = metaRes.rows[0].schema_def.find(
            (c) => c.references?.table === table
          )?.name;
          const fallbackCol = table.endsWith('s') ? `${table.slice(0, -1)}_id` : `${table}_id`;
          const joinCol = fkCol ?? fallbackCol;
          const joinColIdent = quoteIdent(joinCol, 'join column');

          const placeholders = parentIds.map((_, i) => `$${i + 1}`).join(', ');
          const childRowsRes = await db.query<Record<string, unknown>>(
            `SELECT * FROM ${schemaIdent}.${childIdent} WHERE ${joinColIdent} IN (${placeholders})`,
            parentIds
          );

          const grouped = new Map<unknown, Record<string, unknown>[]>();
          for (const cr of childRowsRes.rows) {
            const key = cr[joinCol];
            const list = grouped.get(key) ?? [];
            list.push(cr);
            grouped.set(key, list);
          }

          for (const parentRow of res.rows) {
            parentRow[child] = grouped.get(parentRow.id) ?? [];
          }
        }
      }

      let total: number | undefined;
      if (query.count === 'exact') {
        const countRes = await db.query<{ total: number }>(
          `SELECT COUNT(*)::int AS total FROM ${schemaIdent}.${tableIdent} ${where.sql}`,
          where.params
        );
        total = countRes.rows[0]?.total ?? 0;
      }

      return reply.send({ data: res.rows, count: res.rows.length, ...(total !== undefined ? { total } : {}) });
    }
  );

  app.post(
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

      const policy = await getTablePolicy(db, projectId, table);
      if (!checkRuleAccess(policy.insertRule, request, reply)) return;

      const body = request.body;
      const rawRows = Array.isArray(body) ? body : [body];
      if (
        rawRows.length === 0 ||
        rawRows.some((r) => !r || typeof r !== 'object' || Array.isArray(r))
      ) {
        return reply.code(400).send({ error: 'Request body must be a JSON object or non-empty array of objects' });
      }

      const rowsInput = rawRows.map((r) => {
        const copy = { ...(r as Record<string, unknown>) };
        if (request.keyRole !== 'service' && policy.insertRule === 'owner') {
          copy[policy.ownerColumn] = request.authUser!.id;
        }
        return copy;
      });

      const columns = Object.keys(rowsInput[0]);
      if (columns.length === 0) {
        return reply.code(400).send({ error: 'Insert object must have at least one column' });
      }

      let colIdents: string[];
      try {
        colIdents = columns.map((c) => quoteIdent(c, 'column name'));
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      let conflictSql = '';
      if (typeof query.on_conflict === 'string' && query.on_conflict.trim() !== '') {
        try {
          const conflictCols = query.on_conflict
            .split(',')
            .map((c) => quoteIdent(c.trim(), 'conflict column'));
          const updateCols = columns
            .filter((c) => !query.on_conflict!.toString().split(',').map((x) => x.trim()).includes(c))
            .map((c) => {
              const ci = quoteIdent(c, 'column name');
              return `${ci} = EXCLUDED.${ci}`;
            });
          if (updateCols.length > 0) {
            conflictSql = ` ON CONFLICT (${conflictCols.join(', ')}) DO UPDATE SET ${updateCols.join(', ')}`;
          } else {
            conflictSql = ` ON CONFLICT (${conflictCols.join(', ')}) DO NOTHING`;
          }
        } catch (err: any) {
          return reply.code(400).send({ error: err.message });
        }
      }

      const params: unknown[] = [];
      let idx = 1;
      const valueTuples = rowsInput.map((record) => {
        const placeholders = columns.map((c) => {
          params.push(serializeValue(record[c] ?? null));
          return `$${idx++}`;
        });
        return `(${placeholders.join(', ')})`;
      });

      const schemaIdent = quoteIdent(projectSchemaName(projectId), 'schema');
      const sql = `INSERT INTO ${schemaIdent}.${tableIdent} (${colIdents.join(', ')}) VALUES ${valueTuples.join(', ')}${conflictSql} RETURNING *`;

      try {
        const res = await db.query(sql, params);
        hub?.broadcast(projectId, `table:${table}`, {
          type: 'db_change',
          table,
          event: 'INSERT',
          data: res.rows,
        });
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
        if (err?.code === '23503') {
          return reply.code(400).send({ error: `Foreign key constraint violation: ${err.detail ?? err.message}` });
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

      const policy = await getTablePolicy(db, projectId, table);
      if (!checkRuleAccess(policy.updateRule, request, reply)) return;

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

      const ownerFilter =
        request.keyRole !== 'service' && policy.updateRule === 'owner'
          ? { sql: quoteIdent(policy.ownerColumn, 'owner column'), param: request.authUser!.id }
          : undefined;

      let where: WhereClauseResult;
      try {
        where = buildWhereClause(query, idx, ownerFilter);
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      if (!where.hasFilters) {
        return reply.code(400).send({ error: 'PATCH requires at least one query filter (e.g. ?id=eq.<uuid>)' });
      }

      const schemaIdent = quoteIdent(projectSchemaName(projectId), 'schema');
      const sql = `UPDATE ${schemaIdent}.${tableIdent} SET ${setClauses.join(', ')} ${where.sql} RETURNING *`;
      const res = await db.query(sql, [...params, ...where.params]);
      hub?.broadcast(projectId, `table:${table}`, {
        type: 'db_change',
        table,
        event: 'UPDATE',
        data: res.rows,
      });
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

      const policy = await getTablePolicy(db, projectId, table);
      if (!checkRuleAccess(policy.deleteRule, request, reply)) return;

      const ownerFilter =
        request.keyRole !== 'service' && policy.deleteRule === 'owner'
          ? { sql: quoteIdent(policy.ownerColumn, 'owner column'), param: request.authUser!.id }
          : undefined;

      let where: WhereClauseResult;
      try {
        where = buildWhereClause(query, 1, ownerFilter);
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      if (!where.hasFilters) {
        return reply.code(400).send({ error: 'DELETE requires at least one query filter (e.g. ?id=eq.<uuid>)' });
      }

      const schemaIdent = quoteIdent(projectSchemaName(projectId), 'schema');
      const sql = `DELETE FROM ${schemaIdent}.${tableIdent} ${where.sql} RETURNING *`;
      const res = await db.query(sql, where.params);
      hub?.broadcast(projectId, `table:${table}`, {
        type: 'db_change',
        table,
        event: 'DELETE',
        data: res.rows,
      });
      return reply.send({ data: res.rows });
    }
  );
}
