import type { DbClient } from '../db/client.js';

export const TIER_QUOTAS = {
  free: {
    maxTables: 50,
    maxFunctions: 10,
    maxStorageBytes: 1024 * 1024 * 1024, // 1 GB
  },
  pro: {
    maxTables: 500,
    maxFunctions: 100,
    maxStorageBytes: 100 * 1024 * 1024 * 1024, // 100 GB
  },
  custom: {
    maxTables: 10000,
    maxFunctions: 2000,
    maxStorageBytes: 1024 * 1024 * 1024 * 1024, // 1 TB
  },
} as const;

export async function checkTableQuota(db: DbClient, projectId: string, planTier = 'free') {
  const tier = (planTier as keyof typeof TIER_QUOTAS) in TIER_QUOTAS ? (planTier as keyof typeof TIER_QUOTAS) : 'free';
  const res = await db.query<{ c: number }>(
    `SELECT COUNT(*)::int AS c FROM _msb_tables WHERE project_id = $1`,
    [projectId]
  );
  const count = res.rows[0]?.c ?? 0;
  if (count >= TIER_QUOTAS[tier].maxTables) {
    return `Table quota reached for "${tier}" plan (${TIER_QUOTAS[tier].maxTables} tables). Upgrade to Stackwire Pro ($19/mo).`;
  }
  return null;
}

export async function checkFunctionQuota(db: DbClient, projectId: string, planTier = 'free') {
  const tier = (planTier as keyof typeof TIER_QUOTAS) in TIER_QUOTAS ? (planTier as keyof typeof TIER_QUOTAS) : 'free';
  const res = await db.query<{ c: number }>(
    `SELECT COUNT(*)::int AS c FROM _msb_functions WHERE project_id = $1`,
    [projectId]
  );
  const count = res.rows[0]?.c ?? 0;
  if (count >= TIER_QUOTAS[tier].maxFunctions) {
    return `Edge Function quota reached for "${tier}" plan (${TIER_QUOTAS[tier].maxFunctions} functions). Upgrade to Stackwire Pro ($19/mo).`;
  }
  return null;
}

export async function checkStorageQuota(
  db: DbClient,
  projectId: string,
  incomingBytes: number,
  planTier = 'free'
) {
  const tier = (planTier as keyof typeof TIER_QUOTAS) in TIER_QUOTAS ? (planTier as keyof typeof TIER_QUOTAS) : 'free';
  const res = await db.query<{ bytes: number }>(
    `SELECT COALESCE(SUM(size_bytes), 0)::int AS bytes FROM _msb_objects WHERE project_id = $1`,
    [projectId]
  );
  const used = res.rows[0]?.bytes ?? 0;
  if (used + incomingBytes > TIER_QUOTAS[tier].maxStorageBytes) {
    return `Storage quota exceeded for "${tier}" plan. Upgrade to Stackwire Pro ($19/mo) for 100 GB.`;
  }
  return null;
}
