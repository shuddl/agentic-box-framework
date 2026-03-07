import type { AppEnv } from './env';

interface PresenceState {
  userId: string;
  section: string | null;
  connectedAt: string;
}

export class CollaborationDO implements DurableObject {
  private sessions: Map<WebSocket, PresenceState> = new Map();
  private state: DurableObjectState;
  private env: AppEnv;

  constructor(state: DurableObjectState, env: AppEnv) {
    this.state = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected WebSocket', { status: 426 });
      }

      const pair = new WebSocketPair();
      const [client, server] = [pair[0], pair[1]];

      const userId = url.searchParams.get('userId') ?? 'anonymous';
      this.state.acceptWebSocket(server);
      this.sessions.set(server, {
        userId,
        section: null,
        connectedAt: new Date().toISOString(),
      });

      // Send current presence to new connection
      const presence = Array.from(this.sessions.values());
      server.send(JSON.stringify({ type: 'presence', users: presence }));

      // Broadcast new user to all
      this.broadcast({ type: 'user_joined', userId });

      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === '/users' && request.method === 'GET') {
      const users = Array.from(this.sessions.values());
      return new Response(JSON.stringify({ users }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }


    return new Response('Not found', { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== 'string') return;
    try {
      const data = JSON.parse(message);

      if (data.type === 'navigate') {
        const state = this.sessions.get(ws);
        if (state) {
          state.section = data.section;
          this.broadcast({ type: 'user_navigated', userId: state.userId, section: data.section });
        }
      }

      if (data.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong' }));
      }
    } catch { /* ignore malformed messages */ }
  }

  async webSocketClose(ws: WebSocket) {
    const state = this.sessions.get(ws);
    this.sessions.delete(ws);
    if (state) {
      this.broadcast({ type: 'user_left', userId: state.userId });
    }
  }

  private broadcast(data: Record<string, unknown>) {
    const msg = JSON.stringify(data);
    for (const [ws] of this.sessions) {
      try { ws.send(msg); } catch { this.sessions.delete(ws); }
    }
  }
}
