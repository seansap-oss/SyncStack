import { timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppConfig } from '../config.js';
import type { DbClient } from '../db/client.js';
import type { ProjectRecord } from '../types.js';
import { verifyToken } from '../utils/crypto.js';

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function extractApiKey(request: FastifyRequest): string | undefined {
  const headerKey =
    (request.headers['x-api-key'] as string | undefined) ??
    (request.headers['apikey'] as string | undefined);
  if (headerKey) return headerKey.trim();

  const auth = request.headers.authorization;
  if (auth?.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token.startsWith('msb_anon_') || token.startsWith('msb_service_')) {
      return token;
    }
  }
  return undefined;
}

function extractBearerJwt(request: FastifyRequest): string | undefined {
  const auth = request.headers.authorization;
  if (!auth?.startsWith('Bearer ')) return undefined;
  const token = auth.slice(7).trim();
  if (token.startsWith('msb_anon_') || token.startsWith('msb_service_')) {
    return undefined;
  }
  return token;
}

export function createAuthMiddleware(db: DbClient, config: AppConfig) {
  const failedAdminAttempts = new Map<string, { count: number; lockedUntil: number }>();

  async function requireAdminSecret(request: FastifyRequest, reply: FastifyReply) {
    const ip = request.ip ?? 'unknown';
    const now = Date.now();
    const record = failedAdminAttempts.get(ip);
    if (record && record.lockedUntil > now) {
      return reply.code(429).send({
        error: 'Too many failed admin login attempts. Please wait 5 minutes and try again.',
      });
    }

    const secret = request.headers['x-admin-secret'];
    if (typeof secret !== 'string' || !safeEqualString(secret, config.adminSecret)) {
      const nextCount = (record?.count ?? 0) + 1;
      failedAdminAttempts.set(ip, {
        count: nextCount,
        lockedUntil: nextCount >= 10 ? now + 5 * 60_000 : 0,
      });
      return reply.code(401).send({ error: 'Unauthorized: invalid or missing x-admin-secret' });
    }
    failedAdminAttempts.delete(ip);
  }

  async function requireProjectKey(request: FastifyRequest, reply: FastifyReply) {
    const apiKey = extractApiKey(request);
    if (!apiKey) {
      return reply.code(401).send({ error: 'Missing project API key (x-api-key or apikey header)' });
    }

    const res = await db.query<ProjectRecord>(
      `SELECT id, name, slug, anon_key, service_key, plan_tier, never_pauses, single_device_auth, created_at
       FROM _msb_projects
       WHERE anon_key = $1 OR service_key = $1
       LIMIT 1`,
      [apiKey]
    );

    const project = res.rows[0];
    if (!project) {
      return reply.code(401).send({ error: 'Invalid project API key' });
    }

    request.project = project;
    request.keyRole = safeEqualString(apiKey, project.service_key) ? 'service' : 'anon';

    const jwtToken = extractBearerJwt(request);
    if (jwtToken) {
      try {
        const decoded = verifyToken(jwtToken, config.jwtSecret);
        if (decoded.type === 'access' && decoded.projectId === project.id) {
          let sessionValid = true;
          if (project.single_device_auth && decoded.sid) {
            const uRes = await db.query<{ active_session_id: string }>(
              `SELECT active_session_id FROM _msb_users WHERE id = $1 LIMIT 1`,
              [decoded.sub]
            );
            if (!uRes.rows[0] || uRes.rows[0].active_session_id !== decoded.sid) {
              sessionValid = false;
            }
          }
          if (sessionValid) {
            request.authUser = {
              id: decoded.sub,
              projectId: decoded.projectId,
              email: decoded.email,
              role: decoded.role,
            };
          }
        }
      } catch {
        // Ignore invalid optional JWT on public routes; requireUserJwt enforces it when required.
      }
    }
  }

  async function requireServiceKey(request: FastifyRequest, reply: FastifyReply) {
    await requireProjectKey(request, reply);
    if (reply.sent) return;
    if (request.keyRole !== 'service') {
      return reply.code(403).send({ error: 'Forbidden: service_role API key required' });
    }
  }

  async function requireUserJwt(request: FastifyRequest, reply: FastifyReply) {
    await requireProjectKey(request, reply);
    if (reply.sent) return;

    const jwtToken = extractBearerJwt(request);
    if (!jwtToken) {
      return reply.code(401).send({ error: 'Missing Authorization Bearer access token' });
    }

    try {
      const decoded = verifyToken(jwtToken, config.jwtSecret);
      if (decoded.type !== 'access' || decoded.projectId !== request.project!.id) {
        return reply.code(401).send({ error: 'Invalid token for this project' });
      }
      if (request.project!.single_device_auth && !request.authUser) {
        return reply.code(401).send({ error: 'Session invalidated by another device login' });
      }
      request.authUser = {
        id: decoded.sub,
        projectId: decoded.projectId,
        email: decoded.email,
        role: decoded.role,
      };
    } catch {
      return reply.code(401).send({ error: 'Invalid or expired access token' });
    }
  }

  return {
    requireAdminSecret,
    requireProjectKey,
    requireServiceKey,
    requireUserJwt,
  };
}
