import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, normalize, resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { DbClient } from '../db/client.js';
import { assertValidIdentifier } from '../utils/identifiers.js';

const createBucketSchema = z.object({
  name: z.string().min(1).max(63),
  isPublic: z.boolean().optional().default(false),
});

const uploadJsonSchema = z.object({
  path: z.string().min(1).max(300),
  contentBase64: z.string().min(1),
  mimeType: z.string().min(1).max(120).optional().default('application/octet-stream'),
});

function sanitizeObjectPath(rawPath: string): string {
  const cleaned = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const normalized = normalize(cleaned).replace(/\\/g, '/');
  if (!normalized || normalized === '.' || normalized.startsWith('..') || normalized.includes('/../')) {
    throw new Error('Invalid object path');
  }
  return normalized;
}

export function registerStorageRoutes(
  app: FastifyInstance,
  db: DbClient,
  config: AppConfig,
  middleware: {
    requireProjectKey: (req: any, rep: any) => Promise<unknown>;
    requireServiceKey: (req: any, rep: any) => Promise<unknown>;
  }
) {
  function resolveDiskPath(projectId: string, bucketName: string, objectPath: string): string {
    const base = resolve(config.storageDir, projectId, bucketName);
    const target = resolve(base, objectPath);
    if (!target.startsWith(base)) {
      throw new Error('Path traversal rejected');
    }
    return target;
  }

  app.post(
    '/v1/storage/buckets',
    { preHandler: middleware.requireServiceKey },
    async (request, reply) => {
      const parsed = createBucketSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
      }

      try {
        assertValidIdentifier(parsed.data.name, 'bucket name');
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      const id = randomUUID();
      try {
        const res = await db.query(
          `INSERT INTO _msb_buckets (id, project_id, name, is_public)
           VALUES ($1, $2, $3, $4)
           RETURNING id, name, is_public, created_at`,
          [id, request.project!.id, parsed.data.name, parsed.data.isPublic]
        );
        const row = res.rows[0] as any;
        return reply.code(201).send({
          bucket: {
            id: row.id,
            name: row.name,
            isPublic: row.is_public,
            createdAt: row.created_at,
          },
        });
      } catch (err: any) {
        if (err?.code === '23505') {
          return reply.code(409).send({ error: `Bucket "${parsed.data.name}" already exists` });
        }
        throw err;
      }
    }
  );

  app.get(
    '/v1/storage/buckets',
    { preHandler: middleware.requireProjectKey },
    async (request, reply) => {
      const res = await db.query(
        `SELECT id, name, is_public, created_at
         FROM _msb_buckets
         WHERE project_id = $1
         ORDER BY created_at ASC`,
        [request.project!.id]
      );
      return reply.send({
        buckets: res.rows.map((r: any) => ({
          id: r.id,
          name: r.name,
          isPublic: r.is_public,
          createdAt: r.created_at,
        })),
      });
    }
  );

  app.post(
    '/v1/storage/buckets/:bucket/upload',
    { preHandler: middleware.requireProjectKey },
    async (request, reply) => {
      const { bucket } = request.params as { bucket: string };
      const projectId = request.project!.id;

      const bucketRes = await db.query(
        `SELECT id FROM _msb_buckets WHERE project_id = $1 AND name = $2 LIMIT 1`,
        [projectId, bucket]
      );
      if (bucketRes.rows.length === 0) {
        return reply.code(404).send({ error: `Bucket "${bucket}" not found` });
      }

      const parsed = uploadJsonSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
      }

      let safePath: string;
      let diskPath: string;
      try {
        safePath = sanitizeObjectPath(parsed.data.path);
        diskPath = resolveDiskPath(projectId, bucket, safePath);
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      const buffer = Buffer.from(parsed.data.contentBase64, 'base64');
      await mkdir(join(diskPath, '..'), { recursive: true });
      await writeFile(diskPath, buffer);

      const id = randomUUID();
      const res = await db.query(
        `INSERT INTO _msb_objects (id, project_id, bucket_name, object_path, mime_type, size_bytes)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (project_id, bucket_name, object_path)
         DO UPDATE SET mime_type = EXCLUDED.mime_type, size_bytes = EXCLUDED.size_bytes
         RETURNING id, bucket_name, object_path, mime_type, size_bytes, created_at`,
        [id, projectId, bucket, safePath, parsed.data.mimeType, buffer.length]
      );

      const row = res.rows[0] as any;
      return reply.code(201).send({
        object: {
          id: row.id,
          bucket: row.bucket_name,
          path: row.object_path,
          mimeType: row.mime_type,
          sizeBytes: row.size_bytes,
          createdAt: row.created_at,
        },
      });
    }
  );

  app.get(
    '/v1/storage/buckets/:bucket/files',
    { preHandler: middleware.requireProjectKey },
    async (request, reply) => {
      const { bucket } = request.params as { bucket: string };
      const res = await db.query(
        `SELECT id, bucket_name, object_path, mime_type, size_bytes, created_at
         FROM _msb_objects
         WHERE project_id = $1 AND bucket_name = $2
         ORDER BY created_at DESC`,
        [request.project!.id, bucket]
      );
      return reply.send({
        files: res.rows.map((r: any) => ({
          id: r.id,
          bucket: r.bucket_name,
          path: r.object_path,
          mimeType: r.mime_type,
          sizeBytes: r.size_bytes,
          createdAt: r.created_at,
        })),
      });
    }
  );

  app.post(
    '/v1/storage/buckets/:bucket/sign',
    { preHandler: middleware.requireProjectKey },
    async (request, reply) => {
      const { bucket } = request.params as { bucket: string };
      const body = (request.body ?? {}) as { path?: string; expiresInSeconds?: number };
      if (!body.path) {
        return reply.code(400).send({ error: 'path is required' });
      }
      let safePath: string;
      try {
        safePath = sanitizeObjectPath(body.path);
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }
      const ttl = Math.min(Math.max(Number(body.expiresInSeconds ?? 3600), 10), 86400 * 7);
      const exp = Math.floor(Date.now() / 1000) + ttl;
      const payload = `${request.project!.id}:${bucket}:${safePath}:${exp}`;
      const sig = createHmac('sha256', config.jwtSecret).update(payload).digest('base64url');
      const token = `${request.project!.id}.${exp}.${sig}`;
      return reply.send({
        token,
        expiresAt: new Date(exp * 1000).toISOString(),
        signedUrl: `/v1/storage/buckets/${bucket}/files/${safePath}?token=${encodeURIComponent(token)}`,
      });
    }
  );

  app.get(
    '/v1/storage/buckets/:bucket/files/*',
    async (request, reply) => {
      const params = request.params as { bucket: string; '*': string };
      const query = (request.query ?? {}) as { token?: string };

      let safePath: string;
      try {
        safePath = sanitizeObjectPath(params['*']);
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      let projectId: string | undefined;

      if (query.token) {
        const parts = query.token.split('.');
        if (parts.length === 3) {
          const [pid, expStr, sig] = parts;
          const exp = Number(expStr);
          if (exp > Math.floor(Date.now() / 1000)) {
            const expected = createHmac('sha256', config.jwtSecret)
              .update(`${pid}:${params.bucket}:${safePath}:${exp}`)
              .digest('base64url');
            const a = Buffer.from(sig);
            const b = Buffer.from(expected);
            if (a.length === b.length && timingSafeEqual(a, b)) {
              projectId = pid;
            }
          }
        }
        if (!projectId) {
          return reply.code(401).send({ error: 'Invalid or expired signed URL token' });
        }
      } else if (request.headers['x-api-key'] || request.headers['apikey'] || request.headers.authorization) {
        await middleware.requireProjectKey(request, reply);
        if (reply.sent) return;
        projectId = request.project!.id;
      } else {
        const pubBucket = await db.query<{ project_id: string }>(
          `SELECT project_id FROM _msb_buckets WHERE name = $1 AND is_public = TRUE LIMIT 1`,
          [params.bucket]
        );
        if (!pubBucket.rows[0]) {
          return reply.code(401).send({ error: 'Missing project API key or signed token' });
        }
        projectId = pubBucket.rows[0].project_id;
      }

      const diskPath = resolveDiskPath(projectId, params.bucket, safePath);
      const objRes = await db.query<{ mime_type: string }>(
        `SELECT mime_type FROM _msb_objects
         WHERE project_id = $1 AND bucket_name = $2 AND object_path = $3 LIMIT 1`,
        [projectId, params.bucket, safePath]
      );
      if (objRes.rows.length === 0) {
        return reply.code(404).send({ error: 'File not found' });
      }

      const fileBuffer = await readFile(diskPath);
      return reply.header('Content-Type', objRes.rows[0].mime_type).send(fileBuffer);
    }
  );

  app.delete(
    '/v1/storage/buckets/:bucket/files/*',
    { preHandler: middleware.requireProjectKey },
    async (request, reply) => {
      const params = request.params as { bucket: string; '*': string };
      const projectId = request.project!.id;

      let safePath: string;
      let diskPath: string;
      try {
        safePath = sanitizeObjectPath(params['*']);
        diskPath = resolveDiskPath(projectId, params.bucket, safePath);
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }

      const del = await db.query(
        `DELETE FROM _msb_objects
         WHERE project_id = $1 AND bucket_name = $2 AND object_path = $3
         RETURNING id`,
        [projectId, params.bucket, safePath]
      );
      if (del.rows.length === 0) {
        return reply.code(404).send({ error: 'File not found' });
      }

      await rm(diskPath, { force: true });
      return reply.send({ deleted: safePath });
    }
  );
}
