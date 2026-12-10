export type KeyRole = 'anon' | 'service';

export interface ProjectRecord {
  id: string;
  name: string;
  slug: string;
  anon_key: string;
  service_key: string;
  plan_tier?: string;
  never_pauses?: boolean;
  single_device_auth?: boolean;
  created_at: string;
}

export interface AuthUser {
  id: string;
  projectId: string;
  email: string;
  role: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    project?: ProjectRecord;
    keyRole?: KeyRole;
    authUser?: AuthUser;
  }
}
