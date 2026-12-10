import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { AppConfig } from '../config.js';
import type { DbClient } from '../db/client.js';

export interface StorageDriver {
  readonly kind: 's3' | 'pg' | 'local';
  putObject(projectId: string, bucket: string, path: string, body: Buffer, mimeType: string): Promise<void>;
  getObject(projectId: string, bucket: string, path: string): Promise<Buffer>;
  deleteObject(projectId: string, bucket: string, path: string): Promise<void>;
}

export function createStorageDriver(config: AppConfig, db?: DbClient): StorageDriver {
  if (config.s3Bucket && config.s3AccessKeyId && config.s3SecretAccessKey) {
    const bucketName = config.s3Bucket;
    const s3 = new S3Client({
      region: config.s3Region,
      endpoint: config.s3Endpoint,
      forcePathStyle: Boolean(config.s3Endpoint),
      credentials: {
        accessKeyId: config.s3AccessKeyId,
        secretAccessKey: config.s3SecretAccessKey,
      },
    });

    const objectKey = (projectId: string, bucket: string, path: string) =>
      `${projectId}/${bucket}/${path}`;

    return {
      kind: 's3',
      async putObject(projectId, bucket, path, body, mimeType) {
        await s3.send(
          new PutObjectCommand({
            Bucket: bucketName,
            Key: objectKey(projectId, bucket, path),
            Body: body,
            ContentType: mimeType,
          })
        );
      },
      async getObject(projectId, bucket, path) {
        const res = await s3.send(
          new GetObjectCommand({
            Bucket: bucketName,
            Key: objectKey(projectId, bucket, path),
          })
        );
        const bytes = await res.Body?.transformToByteArray();
        return Buffer.from(bytes ?? []);
      },
      async deleteObject(projectId, bucket, path) {
        await s3.send(
          new DeleteObjectCommand({
            Bucket: bucketName,
            Key: objectKey(projectId, bucket, path),
          })
        );
      },
    };
  }

  // Permanent PostgreSQL BYTEA storage when running on Postgres (e.g. Neon on Vercel) without S3
  if (config.databaseUrl && db) {
    return {
      kind: 'pg',
      async putObject(projectId, bucket, path, body) {
        await db.query(
          `INSERT INTO _msb_storage_blobs (id, project_id, bucket_name, object_path, data)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (project_id, bucket_name, object_path)
           DO UPDATE SET data = EXCLUDED.data`,
          [randomUUID(), projectId, bucket, path, body]
        );
      },
      async getObject(projectId, bucket, path) {
        const res = await db.query<{ data: Buffer }>(
          `SELECT data FROM _msb_storage_blobs
           WHERE project_id = $1 AND bucket_name = $2 AND object_path = $3 LIMIT 1`,
          [projectId, bucket, path]
        );
        if (!res.rows[0]) throw new Error('Blob not found');
        return Buffer.from(res.rows[0].data);
      },
      async deleteObject(projectId, bucket, path) {
        await db.query(
          `DELETE FROM _msb_storage_blobs
           WHERE project_id = $1 AND bucket_name = $2 AND object_path = $3`,
          [projectId, bucket, path]
        );
      },
    };
  }

  function resolveDiskPath(projectId: string, bucketName: string, objectPath: string): string {
    const base = resolve(config.storageDir, projectId, bucketName);
    const target = resolve(base, objectPath);
    if (!target.startsWith(base)) {
      throw new Error('Path traversal rejected');
    }
    return target;
  }

  return {
    kind: 'local',
    async putObject(projectId, bucket, path, body) {
      const diskPath = resolveDiskPath(projectId, bucket, path);
      await mkdir(join(diskPath, '..'), { recursive: true });
      await writeFile(diskPath, body);
    },
    async getObject(projectId, bucket, path) {
      const diskPath = resolveDiskPath(projectId, bucket, path);
      return readFile(diskPath);
    },
    async deleteObject(projectId, bucket, path) {
      const diskPath = resolveDiskPath(projectId, bucket, path);
      await rm(diskPath, { force: true });
    },
  };
}
