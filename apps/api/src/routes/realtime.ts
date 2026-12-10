import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { DbClient } from '../db/client.js';
import type { ProjectRecord } from '../types.js';

export interface SocketLike {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  on(event: 'message', listener: (raw: unknown) => void): void;
  on(event: 'close', listener: () => void): void;
}

interface ClientEntry {
  socket: SocketLike;
  projectId: string;
  channels: Set<string>;
}

export class RealtimeHub {
  private clients = new Set<ClientEntry>();

  addClient(socket: SocketLike, projectId: string, initialChannels: string[] = ['*']) {
    const entry: ClientEntry = {
      socket,
      projectId,
      channels: new Set(initialChannels),
    };
    this.clients.add(entry);

    socket.on('message', (raw: unknown) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          channel?: string;
          event?: string;
          payload?: unknown;
        };

        if (msg.type === 'subscribe' && msg.channel) {
          entry.channels.add(msg.channel);
          socket.send(JSON.stringify({ type: 'subscribed', channel: msg.channel }));
        } else if (msg.type === 'unsubscribe' && msg.channel) {
          entry.channels.delete(msg.channel);
        } else if (msg.type === 'broadcast' && msg.channel) {
          this.broadcast(projectId, msg.channel, {
            type: 'broadcast',
            channel: msg.channel,
            event: msg.event ?? 'message',
            payload: msg.payload ?? null,
          });
        }
      } catch {
        // Ignore malformed JSON frames
      }
    });

    socket.on('close', () => {
      this.clients.delete(entry);
    });
  }

  broadcast(projectId: string, channel: string, data: unknown) {
    const serialized = JSON.stringify(data);
    for (const client of this.clients) {
      if (client.projectId !== projectId) continue;
      if (!client.channels.has(channel) && !client.channels.has('*')) continue;
      if (client.socket.readyState === 1) {
        client.socket.send(serialized);
      }
    }
  }
}

export function registerRealtimeRoutes(
  app: FastifyInstance,
  db: DbClient,
  hub: RealtimeHub,
  requireProjectKey?: (req: any, rep: any) => Promise<unknown>
) {
  app.get('/v1/realtime', { websocket: true }, async (socket, request) => {
    const query = (request.query ?? {}) as { apiKey?: string; channel?: string };
    const apiKey =
      query.apiKey ??
      (request.headers['x-api-key'] as string | undefined) ??
      (request.headers['apikey'] as string | undefined);

    if (!apiKey) {
      socket.close(4001, 'Missing apiKey');
      return;
    }

    const res = await db.query<ProjectRecord>(
      `SELECT id FROM _msb_projects WHERE anon_key = $1 OR service_key = $1 LIMIT 1`,
      [apiKey]
    );
    if (!res.rows[0]) {
      socket.close(4001, 'Invalid apiKey');
      return;
    }

    const channels = query.channel ? [query.channel] : ['*'];
    hub.addClient(socket as unknown as SocketLike, res.rows[0].id, channels);
    socket.send(
      JSON.stringify({
        type: 'connected',
        projectId: res.rows[0].id,
        channels,
      })
    );
  });

  if (!requireProjectKey) return;

  // HTTP Realtime Publish (works on both VPS and Serverless hosts like Vercel!)
  app.post(
    '/v1/realtime/publish',
    { preHandler: requireProjectKey },
    async (request, reply) => {
      const { channel, event = 'message', payload = {} } = (request.body ?? {}) as {
        channel?: string;
        event?: string;
        payload?: unknown;
      };
      if (!channel) {
        return reply.code(400).send({ error: 'channel is required' });
      }
      const id = randomUUID();
      const projectId = request.project!.id;
      const senderId = request.authUser?.id ?? 'anonymous';

      const res = await db.query(
        `INSERT INTO _msb_realtime_messages (id, project_id, channel, event, sender_id, payload)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         RETURNING id, channel, event, sender_id, payload, created_at`,
        [id, projectId, channel, event, senderId, JSON.stringify(payload)]
      );

      hub.broadcast(projectId, channel, {
        type: 'broadcast',
        id,
        channel,
        event,
        senderId,
        payload,
      });

      return reply.code(201).send({ message: res.rows[0] });
    }
  );

  app.get(
    '/v1/realtime/messages',
    { preHandler: requireProjectKey },
    async (request, reply) => {
      const { channel, limit = '50' } = (request.query ?? {}) as {
        channel?: string;
        limit?: string;
      };
      if (!channel) {
        return reply.code(400).send({ error: 'channel query parameter is required' });
      }
      const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
      const res = await db.query(
        `SELECT id, channel, event, sender_id, payload, created_at
         FROM _msb_realtime_messages
         WHERE project_id = $1 AND channel = $2
         ORDER BY created_at DESC
         LIMIT ${lim}`,
        [request.project!.id, channel]
      );
      return reply.send({ messages: res.rows.reverse() });
    }
  );

  // WebRTC Call Rooms & Signaling
  app.post(
    '/v1/calls/rooms',
    { preHandler: requireProjectKey },
    async (request, reply) => {
      const { name = 'mentorship-room', type = 'video' } = (request.body ?? {}) as {
        name?: string;
        type?: 'audio' | 'video';
      };
      const roomId = `${name.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}-${randomUUID().slice(0, 6)}`;
      return reply.code(201).send({
        room: {
          id: roomId,
          type,
          channel: `call:${roomId}`,
          iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
        },
      });
    }
  );

  app.post(
    '/v1/calls/rooms/:room/signal',
    { preHandler: requireProjectKey },
    async (request, reply) => {
      const { room } = request.params as { room: string };
      const { signalType, targetUserId = '', data = {} } = (request.body ?? {}) as {
        signalType?: string;
        targetUserId?: string;
        data?: unknown;
      };
      if (!signalType) {
        return reply.code(400).send({ error: 'signalType is required' });
      }
      const channel = `call:${room}`;
      const id = randomUUID();
      const senderId = request.authUser?.id ?? 'anonymous';
      const payload = { signalType, targetUserId, data };

      await db.query(
        `INSERT INTO _msb_realtime_messages (id, project_id, channel, event, sender_id, payload)
         VALUES ($1, $2, $3, 'webrtc_signal', $4, $5::jsonb)`,
        [id, request.project!.id, channel, senderId, JSON.stringify(payload)]
      );

      hub.broadcast(request.project!.id, channel, {
        type: 'webrtc_signal',
        room,
        senderId,
        ...payload,
      });

      return reply.send({ sent: true, channel });
    }
  );
}
