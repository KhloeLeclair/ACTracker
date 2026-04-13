import { DurableObject } from 'cloudflare:workers'

/**
 * LiveSession Durable Object — manages hibernatable WebSocket connections
 * for real-time collection updates across tabs/devices and friend activity.
 *
 * A single shared instance (named 'live') holds every connected socket. Each
 * socket is tagged at accept time with `user:<userId>` and fanout happens via
 * `ctx.getWebSockets(tag)`. Clients are receive-only — incoming messages are
 * ignored.
 */
export class LiveSession extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/connect') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected WebSocket upgrade', { status: 426 })
      }
      const userId = request.headers.get('X-User-Id')
      if (!userId) {
        return new Response('Missing X-User-Id', { status: 400 })
      }

      const pair = new WebSocketPair()
      const [client, server] = Object.values(pair)

      // Tag the socket so publish can target this user's connections.
      this.ctx.acceptWebSocket(server, ['user:' + userId])

      return new Response(null, { status: 101, webSocket: client })
    }

    if (url.pathname === '/publish') {
      let payload: { tags: string[]; message: unknown }
      try {
        payload = await request.json()
      } catch {
        return new Response('Invalid JSON', { status: 400 })
      }
      const { tags, message } = payload
      if (!Array.isArray(tags)) {
        return new Response('tags must be an array', { status: 400 })
      }

      const serialized = JSON.stringify(message)
      // Dedupe sockets that match multiple tags (shouldn't happen with user:
      // tags, but cheap and safe).
      const seen = new Set<WebSocket>()
      for (const tag of tags) {
        for (const socket of this.ctx.getWebSockets(tag)) {
          if (seen.has(socket)) continue
          seen.add(socket)
          try {
            socket.send(serialized)
          } catch {
            // Socket may be dead — ignore; hibernation will clean up.
          }
        }
      }

      return new Response('ok', { status: 200 })
    }

    return new Response('Not found', { status: 404 })
  }

  async webSocketMessage(_ws: WebSocket, _message: string | ArrayBuffer) {
    // Clients are receive-only; ignore anything they send.
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string, _wasClean: boolean) {
    ws.close(code, reason)
  }

  async webSocketError(ws: WebSocket, _error: unknown) {
    ws.close(1011, 'error')
  }
}
