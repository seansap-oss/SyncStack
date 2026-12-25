import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { DbClient } from '../db/client.js';
import { projectSchemaName, quoteIdent } from '../utils/identifiers.js';

export async function exportProjectSnapshot(db: DbClient, projectId: string) {
  const projRes = await db.query(
    `SELECT id, name, slug, plan_tier, never_pauses, single_device_auth, created_at
     FROM _msb_projects WHERE id = $1 LIMIT 1`,
    [projectId]
  );
  if (!projRes.rows[0]) {
    return null;
  }

  const tablesRes = await db.query<{ name: string; schema_def: unknown }>(
    `SELECT name, schema_def FROM _msb_tables WHERE project_id = $1`,
    [projectId]
  );
  const policiesRes = await db.query(
    `SELECT table_name, select_rule, insert_rule, update_rule, delete_rule, owner_column
     FROM _msb_policies WHERE project_id = $1`,
    [projectId]
  );
  const functionsRes = await db.query(
    `SELECT slug, description, code, is_active FROM _msb_functions WHERE project_id = $1`,
    [projectId]
  );

  const schemaIdent = quoteIdent(projectSchemaName(projectId), 'schema');
  const data: Record<string, unknown[]> = {};
  for (const t of tablesRes.rows) {
    const tableIdent = quoteIdent(t.name, 'table name');
    const rowsRes = await db.query(`SELECT * FROM ${schemaIdent}.${tableIdent}`);
    data[t.name] = rowsRes.rows;
  }

  return {
    exportedAt: new Date().toISOString(),
    project: projRes.rows[0],
    tables: tablesRes.rows,
    policies: policiesRes.rows,
    functions: functionsRes.rows,
    data,
  };
}

export async function saveProjectBackupSnapshot(
  db: DbClient,
  projectId: string,
  label: string,
  source: 'manual' | 'scheduled'
) {
  const snapshot = await exportProjectSnapshot(db, projectId);
  if (!snapshot) return null;

  const jsonStr = JSON.stringify(snapshot);
  const sizeBytes = Buffer.byteLength(jsonStr, 'utf8');
  const id = randomUUID();

  const inserted = await db.query<{
    id: string;
    label: string;
    source: string;
    size_bytes: number;
    created_at: string;
  }>(
    `INSERT INTO _msb_backups (id, project_id, label, source, size_bytes, snapshot)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)
     RETURNING id, label, source, size_bytes, created_at`,
    [id, projectId, label, source, sizeBytes, jsonStr]
  );

  // Keep latest 7 snapshots per project to protect database storage
  await db.query(
    `DELETE FROM _msb_backups
     WHERE project_id = $1
       AND id NOT IN (
         SELECT id FROM _msb_backups WHERE project_id = $1 ORDER BY created_at DESC LIMIT 7
       )`,
    [projectId]
  );

  return inserted.rows[0];
}

export function registerBackupRoutes(
  app: FastifyInstance,
  db: DbClient,
  requireAdminSecret: (req: any, rep: any) => Promise<unknown>
) {
  app.get(
    '/v1/platform/projects/:id/export',
    { preHandler: requireAdminSecret },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const snapshot = await exportProjectSnapshot(db, id);
      if (!snapshot) {
        return reply.code(404).send({ error: 'Project not found' });
      }
      return reply.send(snapshot);
    }
  );

  // Daily Automated Backup Cron (Vercel Cron / external scheduler)
  app.get('/v1/cron/daily-backups', async (request, reply) => {
    const authHeader = String(request.headers.authorization ?? '');
    const adminHeader = String(request.headers['x-admin-secret'] ?? '');
    const cronSecret = process.env.CRON_SECRET;
    const adminSecret = process.env.ADMIN_SECRET;

    const okCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);
    const okAdmin = Boolean(adminSecret && adminHeader === adminSecret);
    if (!okCron && !okAdmin) {
      return reply.code(401).send({ error: 'Unauthorized cron call' });
    }

    const projectsRes = await db.query<{ id: string }>(`SELECT id FROM _msb_projects`);
    let count = 0;
    const stamp = new Date().toISOString().slice(0, 10);
    for (const p of projectsRes.rows) {
      const saved = await saveProjectBackupSnapshot(db, p.id, `Daily auto-backup (${stamp})`, 'scheduled');
      if (saved) count++;
    }
    return reply.send({ ok: true, backedUpProjects: count, date: stamp });
  });
}
