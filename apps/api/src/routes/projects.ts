import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { DbClient } from '../db/client.js';
import type { ProjectRecord } from '../types.js';
import { generateApiKey } from '../utils/crypto.js';
import { projectSchemaName, quoteIdent } from '../utils/identifiers.js';

const createProjectSchema = z.object({
  name: z.string().min(2).max(80),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens')
    .optional(),
  planTier: z.enum(['free', 'pro', 'custom']).optional().default('free'),
});

const updateProjectSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  planTier: z.enum(['free', 'pro', 'custom']).optional(),
  singleDeviceAuth: z.boolean().optional(),
});

function toSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base || `project-${Date.now()}`;
}

function formatProject(row: ProjectRecord) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    anonKey: row.anon_key,
    serviceKey: row.service_key,
    planTier: row.plan_tier ?? 'free',
    neverPauses: row.never_pauses ?? true,
    singleDeviceAuth: row.single_device_auth ?? false,
    createdAt: row.created_at,
  };
}

export function registerProjectRoutes(
  app: FastifyInstance,
  db: DbClient,
  requireAdminSecret: (req: any, rep: any) => Promise<unknown>
) {
  app.post(
    '/v1/platform/projects',
    { preHandler: requireAdminSecret },
    async (request, reply) => {
      const parsed = createProjectSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
      }

      const id = randomUUID();
      const slug = parsed.data.slug ?? `${toSlug(parsed.data.name)}-${id.slice(0, 6)}`;
      const anonKey = generateApiKey('msb_anon');
      const serviceKey = generateApiKey('msb_service');

      try {
        const res = await db.query<ProjectRecord>(
          `INSERT INTO _msb_projects (id, name, slug, anon_key, service_key, plan_tier, never_pauses)
           VALUES ($1, $2, $3, $4, $5, $6, TRUE)
           RETURNING id, name, slug, anon_key, service_key, plan_tier, never_pauses, created_at`,
          [id, parsed.data.name, slug, anonKey, serviceKey, parsed.data.planTier]
        );

        const schemaName = projectSchemaName(id);
        await db.exec(`CREATE SCHEMA IF NOT EXISTS ${quoteIdent(schemaName, 'schema')}`);

        return reply.code(201).send({ project: formatProject(res.rows[0]) });
      } catch (err: any) {
        if (err?.code === '23505') {
          return reply.code(409).send({ error: `Project slug "${slug}" already exists` });
        }
        throw err;
      }
    }
  );

  app.get(
    '/v1/platform/projects',
    { preHandler: requireAdminSecret },
    async (_request, reply) => {
      const res = await db.query<ProjectRecord>(
        `SELECT id, name, slug, anon_key, service_key, plan_tier, never_pauses, single_device_auth, created_at
         FROM _msb_projects
         ORDER BY created_at DESC`
      );
      return reply.send({ projects: res.rows.map(formatProject) });
    }
  );

  app.get(
    '/v1/platform/projects/:id',
    { preHandler: requireAdminSecret },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const res = await db.query<ProjectRecord>(
        `SELECT id, name, slug, anon_key, service_key, plan_tier, never_pauses, single_device_auth, created_at
         FROM _msb_projects
         WHERE id = $1`,
        [id]
      );
      if (!res.rows[0]) {
        return reply.code(404).send({ error: 'Project not found' });
      }
      return reply.send({ project: formatProject(res.rows[0]) });
    }
  );

  app.patch(
    '/v1/platform/projects/:id',
    { preHandler: requireAdminSecret },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const parsed = updateProjectSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
      }
      const res = await db.query<ProjectRecord>(
        `UPDATE _msb_projects
         SET name = COALESCE($2, name),
             plan_tier = COALESCE($3, plan_tier),
             single_device_auth = COALESCE($4, single_device_auth)
         WHERE id = $1
         RETURNING id, name, slug, anon_key, service_key, plan_tier, never_pauses, single_device_auth, created_at`,
        [
          id,
          parsed.data.name ?? null,
          parsed.data.planTier ?? null,
          parsed.data.singleDeviceAuth ?? null,
        ]
      );
      if (!res.rows[0]) {
        return reply.code(404).send({ error: 'Project not found' });
      }
      return reply.send({ project: formatProject(res.rows[0]) });
    }
  );

  app.post(
    '/v1/platform/projects/:id/rotate-keys',
    { preHandler: requireAdminSecret },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const anonKey = generateApiKey('msb_anon');
      const serviceKey = generateApiKey('msb_service');

      const res = await db.query<ProjectRecord>(
        `UPDATE _msb_projects
         SET anon_key = $2, service_key = $3
         WHERE id = $1
         RETURNING id, name, slug, anon_key, service_key, created_at`,
        [id, anonKey, serviceKey]
      );
      if (!res.rows[0]) {
        return reply.code(404).send({ error: 'Project not found' });
      }
      return reply.send({ project: formatProject(res.rows[0]) });
    }
  );
}
