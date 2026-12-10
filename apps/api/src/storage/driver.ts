import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { AppConfig } from '../config.js';

export interface StorageDriver {
  readonly kind: 's3' | 'local';
  putObject(projectId: string, bucket: string, path: string, body: Buffer, mimeType: string): Promise<void>;
  getObject(projectId: string, bucket: string, path: string): Promise<Buffer>;
  deleteObject(projectId: string, bucket: string, path: string): Promise<void>;
}

export function createStorageDriver(config: AppConfig): StorageDriver {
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
