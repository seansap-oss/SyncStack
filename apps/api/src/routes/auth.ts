import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { DbClient } from '../db/client.js';
import { hashPassword, signToken, verifyPassword, verifyToken } from '../utils/crypto.js';

interface UserRow {
  id: string;
  project_id: string;
  email: string;
  password_hash: string;
  role: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(128),
  metadata: z.record(z.unknown()).optional(),
  role: z.string().min(2).max(40).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

function sanitizeUser(user: UserRow) {
  return {
    id: user.id,
    projectId: user.project_id,
    email: user.email,
    role: user.role,
    metadata: user.metadata,
    createdAt: user.created_at,
  };
}

function issueTokens(user: UserRow, jwtSecret: string) {
  const accessToken = signToken(
    {
      sub: user.id,
      projectId: user.project_id,
      email: user.email,
      role: user.role,
      type: 'access',
    },
    jwtSecret,
    '1h'
  );
  const refreshToken = signToken(
    {
      sub: user.id,
      projectId: user.project_id,
      email: user.email,
      role: user.role,
      type: 'refresh',
    },
    jwtSecret,
    '30d'
  );
  return { accessToken, refreshToken };
}

export function registerAuthRoutes(
  app: FastifyInstance,
  db: DbClient,
  config: AppConfig,
  middleware: {
    requireProjectKey: (req: any, rep: any) => Promise<unknown>;
    requireServiceKey: (req: any, rep: any) => Promise<unknown>;
    requireUserJwt: (req: any, rep: any) => Promise<unknown>;
  }
) {
  app.post(
    '/v1/auth/signup',
    { preHandler: middleware.requireProjectKey },
    async (request, reply) => {
      const parsed = signupSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
      }

      const projectId = request.project!.id;
      const email = parsed.data.email.toLowerCase().trim();
      const role =
        request.keyRole === 'service' && parsed.data.role ? parsed.data.role : 'authenticated';

      const id = randomUUID();
      const passwordHash = hashPassword(parsed.data.password);
      const metadata = JSON.stringify(parsed.data.metadata ?? {});

      try {
        const res = await db.query<UserRow>(
          `INSERT INTO _msb_users (id, project_id, email, password_hash, role, metadata)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb)
           RETURNING id, project_id, email, password_hash, role, metadata, created_at`,
          [id, projectId, email, passwordHash, role, metadata]
        );
        const user = res.rows[0];
        const tokens = issueTokens(user, config.jwtSecret);
        return reply.code(201).send({ user: sanitizeUser(user), ...tokens });
      } catch (err: any) {
        if (err?.code === '23505') {
          return reply.code(409).send({ error: 'User with this email already exists' });
        }
        throw err;
      }
    }
  );

  app.post(
    '/v1/auth/login',
    { preHandler: middleware.requireProjectKey },
    async (request, reply) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
      }

      const projectId = request.project!.id;
      const email = parsed.data.email.toLowerCase().trim();

      const res = await db.query<UserRow>(
        `SELECT id, project_id, email, password_hash, role, metadata, created_at
         FROM _msb_users
         WHERE project_id = $1 AND email = $2
         LIMIT 1`,
        [projectId, email]
      );
      const user = res.rows[0];
      if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
        return reply.code(401).send({ error: 'Invalid email or password' });
      }

      const tokens = issueTokens(user, config.jwtSecret);
      return reply.send({ user: sanitizeUser(user), ...tokens });
    }
  );

  app.post(
    '/v1/auth/refresh',
    { preHandler: middleware.requireProjectKey },
    async (request, reply) => {
      const parsed = refreshSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
      }

      try {
        const decoded = verifyToken(parsed.data.refreshToken, config.jwtSecret);
        if (decoded.type !== 'refresh' || decoded.projectId !== request.project!.id) {
          return reply.code(401).send({ error: 'Invalid refresh token' });
        }

        const res = await db.query<UserRow>(
          `SELECT id, project_id, email, password_hash, role, metadata, created_at
           FROM _msb_users
           WHERE id = $1 AND project_id = $2
           LIMIT 1`,
          [decoded.sub, decoded.projectId]
        );
        const user = res.rows[0];
        if (!user) {
          return reply.code(401).send({ error: 'User no longer exists' });
        }

        const tokens = issueTokens(user, config.jwtSecret);
        return reply.send({ user: sanitizeUser(user), ...tokens });
      } catch {
        return reply.code(401).send({ error: 'Invalid or expired refresh token' });
      }
    }
  );

  app.get(
    '/v1/auth/me',
    { preHandler: middleware.requireUserJwt },
    async (request, reply) => {
      const res = await db.query<UserRow>(
        `SELECT id, project_id, email, password_hash, role, metadata, created_at
         FROM _msb_users
         WHERE id = $1 AND project_id = $2
         LIMIT 1`,
        [request.authUser!.id, request.project!.id]
      );
      if (!res.rows[0]) {
        return reply.code(404).send({ error: 'User not found' });
      }
      return reply.send({ user: sanitizeUser(res.rows[0]) });
    }
  );

  app.get(
    '/v1/auth/users',
    { preHandler: middleware.requireServiceKey },
    async (request, reply) => {
      const res = await db.query<UserRow>(
        `SELECT id, project_id, email, password_hash, role, metadata, created_at
         FROM _msb_users
         WHERE project_id = $1
         ORDER BY created_at DESC`,
        [request.project!.id]
      );
      return reply.send({ users: res.rows.map(sanitizeUser) });
    }
  );
}
