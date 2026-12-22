import { createHash, randomBytes, randomUUID } from 'node:crypto';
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

async function issueTokens(user: UserRow, jwtSecret: string, db: DbClient) {
  const sid = randomUUID();
  await db.query(`UPDATE _msb_users SET active_session_id = $1 WHERE id = $2`, [sid, user.id]);
  const accessToken = signToken(
    {
      sub: user.id,
      projectId: user.project_id,
      email: user.email,
      role: user.role,
      sid,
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
      sid,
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
        const tokens = await issueTokens(user, config.jwtSecret, db);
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

      const tokens = await issueTokens(user, config.jwtSecret, db);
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

        const tokens = await issueTokens(user, config.jwtSecret, db);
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

  app.post(
    '/v1/auth/request-reset',
    { preHandler: middleware.requireProjectKey },
    async (request, reply) => {
      const { email } = (request.body ?? {}) as { email?: string };
      if (!email) {
        return reply.code(400).send({ error: 'email is required' });
      }
      const normalized = email.toLowerCase().trim();
      const userRes = await db.query<{ id: string }>(
        `SELECT id FROM _msb_users WHERE project_id = $1 AND email = $2 LIMIT 1`,
        [request.project!.id, normalized]
      );
      if (!userRes.rows[0]) {
        return reply.send({ sent: true });
      }

      const rawToken = randomBytes(24).toString('base64url');
      const tokenHash = createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 3600 * 1000).toISOString();

      await db.query(
        `INSERT INTO _msb_auth_tokens (id, project_id, user_id, token_hash, token_type, expires_at)
         VALUES ($1, $2, $3, $4, 'password_reset', $5)`,
        [randomUUID(), request.project!.id, userRes.rows[0].id, tokenHash, expiresAt]
      );

      if (config.resendApiKey) {
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: 'onboarding@resend.dev',
            to: normalized,
            subject: 'Password Reset Code',
            text: `Your password reset token: ${rawToken}`,
          }),
        }).catch(() => {});
      }

      return reply.send({
        sent: true,
        ...(request.keyRole === 'service' || !config.resendApiKey ? { resetToken: rawToken } : {}),
      });
    }
  );

  app.post(
    '/v1/auth/reset-password',
    { preHandler: middleware.requireProjectKey },
    async (request, reply) => {
      const { token, newPassword } = (request.body ?? {}) as {
        token?: string;
        newPassword?: string;
      };
      if (!token || !newPassword || newPassword.length < 6) {
        return reply.code(400).send({ error: 'Valid token and newPassword (min 6 chars) required' });
      }
      const tokenHash = createHash('sha256').update(token).digest('hex');
      const tokRes = await db.query<{ id: string; user_id: string; expires_at: string }>(
        `SELECT id, user_id, expires_at FROM _msb_auth_tokens
         WHERE project_id = $1 AND token_hash = $2 AND token_type = 'password_reset'
         ORDER BY created_at DESC LIMIT 1`,
        [request.project!.id, tokenHash]
      );
      const tok = tokRes.rows[0];
      if (!tok || new Date(tok.expires_at).getTime() < Date.now()) {
        return reply.code(400).send({ error: 'Invalid or expired reset token' });
      }

      const newHash = hashPassword(newPassword);
      await db.query(`UPDATE _msb_users SET password_hash = $1 WHERE id = $2`, [
        newHash,
        tok.user_id,
      ]);
      await db.query(`DELETE FROM _msb_auth_tokens WHERE id = $1`, [tok.id]);
      return reply.send({ reset: true });
    }
  );

  // Google OAuth 2.0: Redirect + Callback + Direct ID Token Sign-In
  app.get('/v1/auth/google', async (request, reply) => {
    const query = (request.query ?? {}) as { apiKey?: string; redirectTo?: string };
    const sRes = await db.query<{ google_client_id: string }>(
      `SELECT google_client_id FROM _msb_site_settings WHERE id = 1`
    );
    const clientId = process.env.GOOGLE_CLIENT_ID || sRes.rows[0]?.google_client_id || '';
    if (!clientId) {
      return reply.code(400).send({ error: 'Google OAuth Client ID is not configured' });
    }
    const callbackUrl = `${request.protocol}://${request.hostname}/v1/auth/google/callback`;
    const state = Buffer.from(
      JSON.stringify({ apiKey: query.apiKey ?? '', redirectTo: query.redirectTo ?? '' })
    ).toString('base64url');

    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', callbackUrl);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', state);
    return reply.redirect(url.toString());
  });

  app.get('/v1/auth/google/callback', async (request, reply) => {
    const { code = '', state = '' } = (request.query ?? {}) as { code?: string; state?: string };
    if (!code) {
      return reply.code(400).send({ error: 'Missing Google OAuth authorization code' });
    }

    let parsedState: { apiKey?: string; redirectTo?: string } = {};
    try {
      parsedState = JSON.parse(Buffer.from(state, 'base64url').toString('utf8'));
    } catch {
      return reply.code(400).send({ error: 'Invalid OAuth state' });
    }

    const projRes = await db.query<{ id: string }>(
      `SELECT id FROM _msb_projects WHERE anon_key = $1 OR service_key = $1 LIMIT 1`,
      [parsedState.apiKey ?? '']
    );
    const project = projRes.rows[0];
    if (!project) {
      return reply.code(401).send({ error: 'Invalid project API key in OAuth state' });
    }

    const sRes = await db.query<{ google_client_id: string; google_client_secret: string }>(
      `SELECT google_client_id, google_client_secret FROM _msb_site_settings WHERE id = 1`
    );
    const clientId = process.env.GOOGLE_CLIENT_ID || sRes.rows[0]?.google_client_id || '';
    const clientSecret =
      process.env.GOOGLE_CLIENT_SECRET || sRes.rows[0]?.google_client_secret || '';
    const callbackUrl = `${request.protocol}://${request.hostname}/v1/auth/google/callback`;

    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: callbackUrl,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenResp.ok) {
      return reply.code(401).send({ error: 'Failed to exchange Google OAuth code' });
    }
    const tokenJson = (await tokenResp.json()) as { id_token?: string };
    const infoResp = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(
        tokenJson.id_token ?? ''
      )}`
    );
    if (!infoResp.ok) {
      return reply.code(401).send({ error: 'Failed to verify Google ID token' });
    }
    const profile = (await infoResp.json()) as {
      email?: string;
      name?: string;
      picture?: string;
    };
    if (!profile.email) {
      return reply.code(400).send({ error: 'Google account did not return an email' });
    }

    const email = profile.email.toLowerCase().trim();
    const existing = await db.query<UserRow>(
      `SELECT id, project_id, email, password_hash, role, metadata, created_at
       FROM _msb_users WHERE project_id = $1 AND email = $2 LIMIT 1`,
      [project.id, email]
    );

    let user = existing.rows[0];
    if (!user) {
      const id = randomUUID();
      const inserted = await db.query<UserRow>(
        `INSERT INTO _msb_users (id, project_id, email, password_hash, role, metadata)
         VALUES ($1, $2, $3, $4, 'authenticated', $5::jsonb)
         RETURNING id, project_id, email, password_hash, role, metadata, created_at`,
        [
          id,
          project.id,
          email,
          hashPassword(randomBytes(24).toString('hex')),
          JSON.stringify({ provider: 'google', name: profile.name, avatar: profile.picture }),
        ]
      );
      user = inserted.rows[0];
    }

    const tokens = await issueTokens(user, config.jwtSecret, db);
    if (parsedState.redirectTo) {
      const dest = new URL(parsedState.redirectTo);
      dest.searchParams.set('accessToken', tokens.accessToken);
      dest.searchParams.set('refreshToken', tokens.refreshToken);
      return reply.redirect(dest.toString());
    }
    return reply.send({ user: sanitizeUser(user), ...tokens });
  });

  app.post(
    '/v1/auth/google/token',
    { preHandler: middleware.requireProjectKey },
    async (request, reply) => {
      const { idToken } = (request.body ?? {}) as { idToken?: string };
      if (!idToken) {
        return reply.code(400).send({ error: 'idToken is required' });
      }
      const infoResp = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
      );
      if (!infoResp.ok) {
        return reply.code(401).send({ error: 'Invalid Google ID token' });
      }
      const profile = (await infoResp.json()) as {
        email?: string;
        name?: string;
        picture?: string;
      };
      if (!profile.email) {
        return reply.code(400).send({ error: 'Google token missing email' });
      }
      const email = profile.email.toLowerCase().trim();
      const existing = await db.query<UserRow>(
        `SELECT id, project_id, email, password_hash, role, metadata, created_at
         FROM _msb_users WHERE project_id = $1 AND email = $2 LIMIT 1`,
        [request.project!.id, email]
      );
      let user = existing.rows[0];
      if (!user) {
        const inserted = await db.query<UserRow>(
          `INSERT INTO _msb_users (id, project_id, email, password_hash, role, metadata)
           VALUES ($1, $2, $3, $4, 'authenticated', $5::jsonb)
           RETURNING id, project_id, email, password_hash, role, metadata, created_at`,
          [
            randomUUID(),
            request.project!.id,
            email,
            hashPassword(randomBytes(24).toString('hex')),
            JSON.stringify({ provider: 'google', name: profile.name, avatar: profile.picture }),
          ]
        );
        user = inserted.rows[0];
      }
      const tokens = await issueTokens(user, config.jwtSecret, db);
      return reply.send({ user: sanitizeUser(user), ...tokens });
    }
  );

  app.patch(
    '/v1/auth/users/:id',
    { preHandler: middleware.requireServiceKey },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const parsed = z.object({ role: z.string().min(2).max(40) }).safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Role must be 2–40 characters' });
      }
      const res = await db.query<UserRow>(
        `UPDATE _msb_users SET role = $1
         WHERE id = $2 AND project_id = $3
         RETURNING id, project_id, email, password_hash, role, metadata, created_at`,
        [parsed.data.role.trim(), id, request.project!.id]
      );
      if (!res.rows[0]) {
        return reply.code(404).send({ error: 'User not found' });
      }
      return reply.send({ user: sanitizeUser(res.rows[0]) });
    }
  );

  app.delete(
    '/v1/auth/users/:id',
    { preHandler: middleware.requireServiceKey },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const res = await db.query<{ id: string }>(
        `DELETE FROM _msb_users WHERE id = $1 AND project_id = $2 RETURNING id`,
        [id, request.project!.id]
      );
      if (!res.rows[0]) {
        return reply.code(404).send({ error: 'User not found' });
      }
      return reply.send({ deleted: id });
    }
  );
}
