import 'dotenv/config';

export interface AppConfig {
  port: number;
  host: string;
  databaseUrl: string | undefined;
  pgliteDataDir: string;
  storageDir: string;
  jwtSecret: string;
  adminSecret: string;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const isVercel = Boolean(process.env.VERCEL);
  return {
    port: Number(process.env.PORT ?? 4000),
    host: process.env.HOST ?? '0.0.0.0',
    databaseUrl: process.env.DATABASE_URL || undefined,
    pgliteDataDir: process.env.PGLITE_DATA_DIR ?? (isVercel ? '/tmp/pglite' : './data/pglite'),
    storageDir: process.env.STORAGE_DIR ?? (isVercel ? '/tmp/storage' : './data/storage'),
    jwtSecret: process.env.JWT_SECRET ?? 'dev-jwt-secret-change-in-production',
    adminSecret: process.env.ADMIN_SECRET ?? 'dev-admin-secret-change-in-production',
    ...overrides,
  };
}
