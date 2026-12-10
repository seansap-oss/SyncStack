import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { DbClient } from '../db/client.js';
import type { ProjectRecord } from '../types.js';
import { generateApiKey } from '../utils/crypto.js';
import { projectSchemaName, quoteIdent } from '../utils/identifiers.js';

const MCP_TOOLS = [
  {
    name: 'list_projects',
    description: 'List all projects in My Super Base (unlimited, never auto-pauses).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'create_project',
    description: 'Create a new isolated project with anon & service API keys.',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string' }, slug: { type: 'string' }, planTier: { type: 'string' } },
      required: ['name'],
    },
  },
  {
    name: 'list_tables',
    description: 'List all tables in a project.',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' } },
      required: ['projectId'],
    },
  },
  {
    name: 'create_table',
    description: 'Create a PostgreSQL table in a project schema.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        name: { type: 'string' },
        columns: {
          type: 'array',
          items: {
            type: 'object',
            properties: { name: { type: 'string' }, type: { type: 'string' }, nullable: { type: 'boolean' } },
          },
        },
      },
      required: ['projectId', 'name', 'columns'],
    },
  },
  {
    name: 'set_table_policy',
    description: 'Configure access rules (public, authenticated, owner, service_only) on a table.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        table: { type: 'string' },
        selectRule: { type: 'string' },
        insertRule: { type: 'string' },
        updateRule: { type: 'string' },
        deleteRule: { type: 'string' },
        ownerColumn: { type: 'string' },
      },
      required: ['projectId', 'table'],
    },
  },
  {
    name: 'query_rows',
    description: 'Read rows from a project table.',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' }, table: { type: 'string' }, limit: { type: 'number' } },
      required: ['projectId', 'table'],
    },
  },
  {
    name: 'run_sql',
    description: 'Execute any PostgreSQL query inside a project schema.',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' }, query: { type: 'string' } },
      required: ['projectId', 'query'],
    },
  },
  {
    name: 'list_buckets',
    description: 'List storage buckets in a project.',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' } },
      required: ['projectId'],
    },
  },
  {
    name: 'create_bucket',
    description: 'Create a storage bucket in a project.',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' }, name: { type: 'string' }, isPublic: { type: 'boolean' } },
      required: ['projectId', 'name'],
    },
  },
  {
    name: 'deploy_function',
    description: 'Deploy a serverless JavaScript function inside a project.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        slug: { type: 'string' },
        code: { type: 'string' },
        description: { type: 'string' },
      },
      required: ['projectId', 'slug', 'code'],
    },
  },
  {
    name: 'update_storefront',
    description: 'Edit storefront brand name, hero text, menus, or UPI/PayID settings.',
    inputSchema: {
      type: 'object',
      properties: {
        brandName: { type: 'string' },
        heroTitle: { type: 'string' },
        heroSubtitle: { type: 'string' },
        menuItems: { type: 'array', items: { type: 'string' } },
      },
    },
  },
];

export function registerMcpAndOpenApiRoutes(
  app: FastifyInstance,
  db: DbClient,
  requireAdminSecret: (req: any, rep: any) => Promise<unknown>
) {
  const llmsText = (baseUrl: string) => `# Stackwire Cloud — AI Coder Integration Guide (/llms.txt)
Base URL: ${baseUrl}
SDK: npm install @stackwire/js

## Quickstart (@stackwire/js)
import { createClient } from '@stackwire/js';
const db = createClient('${baseUrl}', '<PROJECT_ANON_KEY>');

// Auth
await db.auth.signUp({ email, password });
await db.auth.signInWithPassword({ email, password });
db.auth.signInWithOAuth({ provider: 'google', redirectTo: window.location.origin });

// Database CRUD + Nested Joins + Live Sync
const { data } = await db.from('courses').select('*').include('lessons').eq('active', true).execute();
await db.from('courses').insert({ title: 'UPSC GS' });
await db.from('answers').upsert({ attempt_key: 'u1_q1', answer: 'B' }, 'attempt_key');
const unsub = db.from('messages').order('created_at', false).subscribe((rows) => console.log(rows));

// Storage & Edge Functions
await db.storage.from('pdfs').upload('notes.pdf', base64String, 'application/pdf');
await db.realtime.publish('room_1', 'chat', { text: 'Hello' });

## MCP Server (Cursor, Claude Desktop, Antigravity, Windsurf)
Endpoint: POST ${baseUrl}/v1/mcp
Auth Header: x-api-key: <PROJECT_SERVICE_KEY> (or x-admin-secret for platform admin)

## OpenAPI 3.0 (ChatGPT Actions)
Spec URL: ${baseUrl}/v1/openapi.json
`;

  app.get('/llms.txt', async (request, reply) => {
    const baseUrl = `${request.protocol}://${request.hostname}`;
    return reply.header('Content-Type', 'text/plain; charset=utf-8').send(llmsText(baseUrl));
  });

  app.get('/v1/llms.txt', async (request, reply) => {
    const baseUrl = `${request.protocol}://${request.hostname}`;
    return reply.header('Content-Type', 'text/plain; charset=utf-8').send(llmsText(baseUrl));
  });

  app.get('/v1/openapi.json', async (request, reply) => {
    const baseUrl = `${request.protocol}://${request.hostname}`;
    return reply.send({
      openapi: '3.0.3',
      info: {
        title: 'Stackwire Cloud API',
        version: '0.5.0',
        description:
          'Stackwire BaaS API compatible with Bolt, Cursor, Anthropic Claude, OpenAI GPT-4o / ChatGPT Actions, Google Gemini, Codex, and Antigravity.',
      },
      servers: [{ url: baseUrl }],
      paths: {
        '/health': { get: { summary: 'Health check' } },
        '/v1/platform/projects': {
          get: { summary: 'List projects (x-admin-secret)' },
          post: { summary: 'Create project (x-admin-secret)' },
        },
        '/v1/auth/signup': { post: { summary: 'Sign up project user' } },
        '/v1/auth/login': { post: { summary: 'Log in project user' } },
        '/v1/tables': {
          get: { summary: 'List project tables' },
          post: { summary: 'Create project table (supports foreign keys)' },
        },
        '/v1/policies/{table}': {
          get: { summary: 'Get table access policy' },
          put: { summary: 'Set table access policy (public/authenticated/owner/service_only)' },
        },
        '/v1/rest/{table}': {
          get: { summary: 'Query rows (supports filters, order, limit, count=exact)' },
          post: { summary: 'Insert or upsert rows (?on_conflict=...)' },
          patch: { summary: 'Update rows' },
          delete: { summary: 'Delete rows' },
        },
        '/v1/sql': { post: { summary: 'Execute SQL in project schema' } },
        '/v1/functions': {
          get: { summary: 'List serverless functions' },
          post: { summary: 'Deploy serverless function' },
        },
        '/v1/functions/{slug}/invoke': { post: { summary: 'Invoke serverless function' } },
        '/v1/storage/buckets': {
          get: { summary: 'List storage buckets' },
          post: { summary: 'Create storage bucket' },
        },
        '/v1/ai/assist': { post: { summary: 'AI Schema & SQL Copilot (Claude/OpenAI/Gemini)' } },
        '/v1/ai/chat': { post: { summary: 'Storefront AI Assistant' } },
        '/v1/mcp': { post: { summary: 'JSON-RPC 2.0 MCP Server endpoint' } },
      },
    });
  });

  app.post('/v1/mcp', async (request, reply) => {
    let scopedProjectId: string | null = null;
    const apiKey =
      (request.headers['x-api-key'] as string | undefined) ??
      (request.headers['apikey'] as string | undefined);

    if (apiKey?.startsWith('msb_service_')) {
      const pRes = await db.query<{ id: string }>(
        `SELECT id FROM _msb_projects WHERE service_key = $1 LIMIT 1`,
        [apiKey.trim()]
      );
      if (!pRes.rows[0]) {
        return reply.code(401).send({ error: 'Invalid project service_role API key' });
      }
      scopedProjectId = pRes.rows[0].id;
    } else {
      await requireAdminSecret(request, reply);
      if (reply.sent) return;
    }

    const body = request.body as {
      jsonrpc?: string;
      id?: string | number | null;
      method?: string;
      params?: Record<string, any>;
    };

    const id = body?.id ?? null;

    if (body?.method === 'initialize') {
      return reply.send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          serverInfo: { name: 'my-super-base-mcp', version: '0.4.0' },
          capabilities: { tools: {} },
        },
      });
    }

    if (body?.method === 'tools/list') {
      return reply.send({ jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } });
    }

    if (body?.method === 'tools/call') {
      const toolName = body.params?.name as string;
      const args = (body.params?.arguments ?? {}) as Record<string, any>;
      if (scopedProjectId) {
        if (['list_projects', 'create_project', 'update_storefront'].includes(toolName)) {
          return reply.send({
            jsonrpc: '2.0',
            id,
            error: { code: -32603, message: `Tool "${toolName}" requires platform admin secret` },
          });
        }
        args.projectId = scopedProjectId;
      }

      try {
        let data: unknown;
        switch (toolName) {
          case 'list_projects': {
            const res = await db.query<ProjectRecord>(
              `SELECT id, name, slug, anon_key, service_key, plan_tier, never_pauses, created_at FROM _msb_projects ORDER BY created_at DESC`
            );
            data = res.rows;
            break;
          }
          case 'create_project': {
            const projId = randomUUID();
            const slug =
              args.slug ??
              `${String(args.name)
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '')}-${projId.slice(0, 6)}`;
            const anonKey = generateApiKey('msb_anon');
            const serviceKey = generateApiKey('msb_service');
            const res = await db.query<ProjectRecord>(
              `INSERT INTO _msb_projects (id, name, slug, anon_key, service_key, plan_tier, never_pauses)
               VALUES ($1, $2, $3, $4, $5, $6, TRUE)
               RETURNING id, name, slug, anon_key, service_key, plan_tier, never_pauses, created_at`,
              [projId, args.name, slug, anonKey, serviceKey, args.planTier ?? 'free']
            );
            await db.exec(
              `CREATE SCHEMA IF NOT EXISTS ${quoteIdent(projectSchemaName(projId), 'schema')}`
            );
            data = res.rows[0];
            break;
          }
          case 'list_tables': {
            const res = await db.query(
              `SELECT id, name, schema_def, created_at FROM _msb_tables WHERE project_id = $1`,
              [args.projectId]
            );
            data = res.rows;
            break;
          }
          case 'create_table': {
            const schemaIdent = quoteIdent(projectSchemaName(String(args.projectId)), 'schema');
            const tableIdent = quoteIdent(String(args.name), 'table name');
            const cols = (args.columns as Array<{ name: string; type: string; nullable?: boolean }>)
              .map((c) => {
                const ci = quoteIdent(c.name, 'column name');
                const pgType = c.type.toUpperCase();
                return `${ci} ${pgType}${c.nullable === false ? ' NOT NULL' : ''}`;
              })
              .join(', ');
            await db.exec(
              `CREATE TABLE ${schemaIdent}.${tableIdent} ("id" UUID PRIMARY KEY DEFAULT gen_random_uuid(), "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(), ${cols})`
            );
            const tid = randomUUID();
            await db.query(
              `INSERT INTO _msb_tables (id, project_id, name, schema_def) VALUES ($1, $2, $3, $4::jsonb)`,
              [tid, args.projectId, args.name, JSON.stringify(args.columns)]
            );
            data = { id: tid, name: args.name, columns: args.columns };
            break;
          }
          case 'set_table_policy': {
            const pid = randomUUID();
            await db.query(
              `INSERT INTO _msb_policies (id, project_id, table_name, select_rule, insert_rule, update_rule, delete_rule, owner_column)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
               ON CONFLICT (project_id, table_name)
               DO UPDATE SET select_rule = EXCLUDED.select_rule, insert_rule = EXCLUDED.insert_rule, update_rule = EXCLUDED.update_rule, delete_rule = EXCLUDED.delete_rule, owner_column = EXCLUDED.owner_column`,
              [
                pid,
                args.projectId,
                args.table,
                args.selectRule ?? 'public',
                args.insertRule ?? 'public',
                args.updateRule ?? 'public',
                args.deleteRule ?? 'public',
                args.ownerColumn ?? 'user_id',
              ]
            );
            data = { table: args.table, updated: true };
            break;
          }
          case 'query_rows': {
            const schemaIdent = quoteIdent(projectSchemaName(String(args.projectId)), 'schema');
            const tableIdent = quoteIdent(String(args.table), 'table name');
            const limit = Math.min(Math.max(Number(args.limit ?? 50), 1), 500);
            const res = await db.query(
              `SELECT * FROM ${schemaIdent}.${tableIdent} LIMIT ${limit}`
            );
            data = res.rows;
            break;
          }
          case 'run_sql': {
            const schemaIdent = quoteIdent(projectSchemaName(String(args.projectId)), 'schema');
            await db.exec(`SET search_path TO ${schemaIdent}, public`);
            try {
              const res = await db.query(String(args.query));
              data = { rows: res.rows, rowCount: res.rowCount };
            } finally {
              await db.exec(`SET search_path TO public`).catch(() => {});
            }
            break;
          }
          case 'list_buckets': {
            const res = await db.query(
              `SELECT id, name, is_public, created_at FROM _msb_buckets WHERE project_id = $1`,
              [args.projectId]
            );
            data = res.rows;
            break;
          }
          case 'create_bucket': {
            const bid = randomUUID();
            const res = await db.query(
              `INSERT INTO _msb_buckets (id, project_id, name, is_public) VALUES ($1, $2, $3, $4) RETURNING *`,
              [bid, args.projectId, args.name, Boolean(args.isPublic)]
            );
            data = res.rows[0];
            break;
          }
          case 'deploy_function': {
            const fid = randomUUID();
            const res = await db.query(
              `INSERT INTO _msb_functions (id, project_id, slug, description, code, is_active)
               VALUES ($1, $2, $3, $4, $5, TRUE)
               ON CONFLICT (project_id, slug) DO UPDATE SET code = EXCLUDED.code, description = EXCLUDED.description
               RETURNING id, slug, description, is_active`,
              [fid, args.projectId, args.slug, args.description ?? '', args.code]
            );
            data = res.rows[0];
            break;
          }
          case 'update_storefront': {
            await db.query(
              `UPDATE _msb_site_settings
               SET brand_name = COALESCE($1, brand_name),
                   hero_title = COALESCE($2, hero_title),
                   hero_subtitle = COALESCE($3, hero_subtitle),
                   menu_items = COALESCE($4::jsonb, menu_items)
               WHERE id = 1`,
              [
                args.brandName ?? null,
                args.heroTitle ?? null,
                args.heroSubtitle ?? null,
                args.menuItems ? JSON.stringify(args.menuItems) : null,
              ]
            );
            data = { updated: true };
            break;
          }
          default:
            return reply.send({
              jsonrpc: '2.0',
              id,
              error: { code: -32601, message: `Unknown MCP tool: ${toolName}` },
            });
        }

        return reply.send({
          jsonrpc: '2.0',
          id,
          result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] },
        });
      } catch (err: any) {
        return reply.send({
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: err?.message ?? 'Tool execution failed' }],
          },
        });
      }
    }

    return reply.send({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${body?.method}` },
    });
  });
}
