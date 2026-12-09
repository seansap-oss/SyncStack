import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { DbClient } from '../db/client.js';
import type { ProjectRecord } from '../types.js';
import { generateApiKey } from '../utils/crypto.js';
import { projectSchemaName, quoteIdent } from '../utils/identifiers.js';

const MCP_TOOLS = [
  {
    name: 'list_projects',
    description: 'List all projects in My Super Base (requires admin secret).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'create_project',
    description: 'Create a new isolated project with anon & service API keys.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        slug: { type: 'string' },
      },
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
    name: 'run_sql',
    description: 'Execute a SQL query inside a project schema.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        query: { type: 'string' },
      },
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
];

export function registerMcpAndOpenApiRoutes(
  app: FastifyInstance,
  db: DbClient,
  requireAdminSecret: (req: any, rep: any) => Promise<unknown>
) {
  app.get('/v1/openapi.json', async (request, reply) => {
    const baseUrl = `${request.protocol}://${request.hostname}`;
    return reply.send({
      openapi: '3.0.3',
      info: {
        title: 'My Super Base API',
        version: '0.2.0',
        description:
          'Self-hosted multi-project Backend-as-a-Service API for Auth, Postgres Tables, Dynamic REST CRUD, Storage, SQL, and Storefront.',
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
          post: { summary: 'Create project table' },
        },
        '/v1/rest/{table}': {
          get: { summary: 'Query rows from table' },
          post: { summary: 'Insert rows into table' },
          patch: { summary: 'Update rows in table' },
          delete: { summary: 'Delete rows from table' },
        },
        '/v1/sql': { post: { summary: 'Execute SQL in project schema' } },
        '/v1/storage/buckets': {
          get: { summary: 'List storage buckets' },
          post: { summary: 'Create storage bucket' },
        },
        '/v1/mcp': { post: { summary: 'JSON-RPC 2.0 MCP Server endpoint' } },
      },
    });
  });

  app.post(
    '/v1/mcp',
    { preHandler: requireAdminSecret },
    async (request, reply) => {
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
            serverInfo: { name: 'my-super-base-mcp', version: '0.2.0' },
            capabilities: { tools: {} },
          },
        });
      }

      if (body?.method === 'tools/list') {
        return reply.send({
          jsonrpc: '2.0',
          id,
          result: { tools: MCP_TOOLS },
        });
      }

      if (body?.method === 'tools/call') {
        const toolName = body.params?.name as string;
        const args = (body.params?.arguments ?? {}) as Record<string, any>;

        try {
          let data: unknown;
          switch (toolName) {
            case 'list_projects': {
              const res = await db.query<ProjectRecord>(
                `SELECT id, name, slug, anon_key, service_key, created_at FROM _msb_projects ORDER BY created_at DESC`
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
                `INSERT INTO _msb_projects (id, name, slug, anon_key, service_key)
                 VALUES ($1, $2, $3, $4, $5)
                 RETURNING id, name, slug, anon_key, service_key, created_at`,
                [projId, args.name, slug, anonKey, serviceKey]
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
            result: {
              content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
            },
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
    }
  );
}
