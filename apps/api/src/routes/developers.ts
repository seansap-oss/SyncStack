import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { DbClient } from '../db/client.js';
import type { ProjectRecord } from '../types.js';
import { generateApiKey, hashPassword, signToken, verifyPassword, verifyToken } from '../utils/crypto.js';
import { projectSchemaName, quoteIdent } from '../utils/identifiers.js';

interface DevRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  plan_tier: 'free' | 'pro' | 'custom';
  created_at: string;
}

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(128),
  fullName: z.string().min(2).max(80).optional().default(''),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const createProjectSchema = z.object({
  name: z.string().min(2).max(80),
});

const PLAN_LIMITS = {
  free: {
    priceMonthlyUsd: 0,
    maxDbMb: 500,
    maxStorageMb: 1024,
    maxMau: 50000,
    neverPauses: true,
  },
  pro: {
    priceMonthlyUsd: 16,
    maxDbMb: 8192,
    maxStorageMb: 102400,
    maxMau: 100000,
    neverPauses: true,
  },
  custom: {
    priceMonthlyUsd: 49,
    maxDbMb: 102400,
    maxStorageMb: 1024000,
    maxMau: 1000000,
    neverPauses: true,
  },
};

export function registerDeveloperRoutes(
  app: FastifyInstance,
  db: DbClient,
  config: AppConfig
) {
  async function requireDevJwt(request: FastifyRequest, reply: FastifyReply): Promise<DevRow | null> {
    const auth = request.headers.authorization;
    if (!auth?.startsWith('Bearer ')) {
      reply.code(401).send({ error: 'Missing developer Bearer token' });
      return null;
    }
    try {
      const decoded = verifyToken(auth.slice(7).trim(), config.jwtSecret);
      if (decoded.projectId !== '__platform_dev__') {
        reply.code(401).send({ error: 'Invalid developer token' });
        return null;
      }
      const res = await db.query<DevRow>(`SELECT * FROM _msb_developers WHERE id = $1 LIMIT 1`, [
        decoded.sub,
      ]);
      if (!res.rows[0]) {
        reply.code(401).send({ error: 'Developer account not found' });
        return null;
      }
      return res.rows[0];
    } catch {
      reply.code(401).send({ error: 'Invalid or expired developer token' });
      return null;
    }
  }

  function signDevToken(dev: DevRow) {
    return signToken(
      {
        sub: dev.id,
        projectId: '__platform_dev__',
        email: dev.email,
        role: dev.plan_tier,
        type: 'access',
      },
      config.jwtSecret,
      '7d'
    );
  }

  function sanitizeDev(dev: DevRow) {
    return {
      id: dev.id,
      email: dev.email,
      fullName: dev.full_name,
      planTier: dev.plan_tier,
      limits: PLAN_LIMITS[dev.plan_tier] ?? PLAN_LIMITS.free,
      createdAt: dev.created_at,
    };
  }

  app.post('/v1/dev/signup', async (request, reply) => {
    const parsed = signupSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
    }
    const id = randomUUID();
    const email = parsed.data.email.toLowerCase().trim();
    try {
      const res = await db.query<DevRow>(
        `INSERT INTO _msb_developers (id, email, password_hash, full_name, plan_tier)
         VALUES ($1, $2, $3, $4, 'free')
         RETURNING *`,
        [id, email, hashPassword(parsed.data.password), parsed.data.fullName]
      );
      const dev = res.rows[0];
      return reply.code(201).send({ developer: sanitizeDev(dev), token: signDevToken(dev) });
    } catch (err: any) {
      if (err?.code === '23505') {
        return reply.code(409).send({ error: 'Developer account already exists' });
      }
      throw err;
    }
  });

  app.post('/v1/dev/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Validation failed' });
    }
    const res = await db.query<DevRow>(`SELECT * FROM _msb_developers WHERE email = $1 LIMIT 1`, [
      parsed.data.email.toLowerCase().trim(),
    ]);
    const dev = res.rows[0];
    if (!dev || !verifyPassword(parsed.data.password, dev.password_hash)) {
      return reply.code(401).send({ error: 'Invalid email or password' });
    }
    return reply.send({ developer: sanitizeDev(dev), token: signDevToken(dev) });
  });

  app.get('/v1/dev/me', async (request, reply) => {
    const dev = await requireDevJwt(request, reply);
    if (!dev) return;
    return reply.send({ developer: sanitizeDev(dev) });
  });

  app.get('/v1/dev/projects', async (request, reply) => {
    const dev = await requireDevJwt(request, reply);
    if (!dev) return;
    const res = await db.query<ProjectRecord>(
      `SELECT id, name, slug, anon_key, service_key, plan_tier, never_pauses, single_device_auth, created_at
       FROM _msb_projects
       WHERE developer_id = $1
       ORDER BY created_at DESC`,
      [dev.id]
    );
    return reply.send({
      projects: res.rows.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        anonKey: p.anon_key,
        serviceKey: p.service_key,
        planTier: p.plan_tier ?? dev.plan_tier,
        neverPauses: p.never_pauses ?? true,
        singleDeviceAuth: p.single_device_auth ?? false,
        createdAt: p.created_at,
      })),
    });
  });

  app.post('/v1/dev/projects', async (request, reply) => {
    const dev = await requireDevJwt(request, reply);
    if (!dev) return;
    const parsed = createProjectSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Validation failed' });
    }

    const id = randomUUID();
    const baseSlug = parsed.data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 35);
    const slug = `${baseSlug || 'app'}-${id.slice(0, 6)}`;
    const anonKey = generateApiKey('msb_anon');
    const serviceKey = generateApiKey('msb_service');

    const res = await db.query<ProjectRecord>(
      `INSERT INTO _msb_projects (id, name, slug, anon_key, service_key, plan_tier, never_pauses, developer_id)
       VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7)
       RETURNING id, name, slug, anon_key, service_key, plan_tier, never_pauses, single_device_auth, created_at`,
      [id, parsed.data.name, slug, anonKey, serviceKey, dev.plan_tier, dev.id]
    );
    await db.exec(`CREATE SCHEMA IF NOT EXISTS ${quoteIdent(projectSchemaName(id), 'schema')}`);
    const p = res.rows[0];
    return reply.code(201).send({
      project: {
        id: p.id,
        name: p.name,
        slug: p.slug,
        anonKey: p.anon_key,
        serviceKey: p.service_key,
        planTier: p.plan_tier ?? dev.plan_tier,
        neverPauses: true,
        singleDeviceAuth: false,
        createdAt: p.created_at,
      },
    });
  });

  app.get('/v1/dev/projects/:id/usage', async (request, reply) => {
    const dev = await requireDevJwt(request, reply);
    if (!dev) return;
    const { id } = request.params as { id: string };

    const projRes = await db.query<ProjectRecord>(
      `SELECT id, plan_tier FROM _msb_projects WHERE id = $1 AND developer_id = $2 LIMIT 1`,
      [id, dev.id]
    );
    if (!projRes.rows[0]) {
      return reply.code(404).send({ error: 'Project not found' });
    }

    const [tables, users, objects, funcs, logs] = await Promise.all([
      db.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM _msb_tables WHERE project_id = $1`, [id]),
      db.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM _msb_users WHERE project_id = $1`, [id]),
      db.query<{ bytes: number }>(
        `SELECT COALESCE(SUM(size_bytes), 0)::int AS bytes FROM _msb_objects WHERE project_id = $1`,
        [id]
      ),
      db.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM _msb_functions WHERE project_id = $1`, [id]),
      db.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM _msb_logs WHERE project_id = $1`, [id]),
    ]);

    const tier = (projRes.rows[0].plan_tier as 'free' | 'pro' | 'custom') ?? 'free';
    return reply.send({
      planTier: tier,
      limits: PLAN_LIMITS[tier] ?? PLAN_LIMITS.free,
      usage: {
        tablesCount: tables.rows[0]?.c ?? 0,
        usersCount: users.rows[0]?.c ?? 0,
        storageBytes: objects.rows[0]?.bytes ?? 0,
        functionsCount: funcs.rows[0]?.c ?? 0,
        apiRequests: logs.rows[0]?.c ?? 0,
      },
    });
  });

  app.post('/v1/dev/upgrade', async (request, reply) => {
    const dev = await requireDevJwt(request, reply);
    if (!dev) return;
    const { planTier = 'pro' } = (request.body ?? {}) as { planTier?: 'free' | 'pro' | 'custom' };
    await db.query(`UPDATE _msb_developers SET plan_tier = $1 WHERE id = $2`, [planTier, dev.id]);
    await db.query(`UPDATE _msb_projects SET plan_tier = $1 WHERE developer_id = $2`, [planTier, dev.id]);
    return reply.send({
      upgraded: true,
      planTier,
      limits: PLAN_LIMITS[planTier] ?? PLAN_LIMITS.pro,
    });
  });
}
