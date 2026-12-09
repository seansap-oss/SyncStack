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
  hub: RealtimeHub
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
}
