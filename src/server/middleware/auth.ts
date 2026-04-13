import { createMiddleware } from 'hono/factory'
import { createAuth } from '../auth'
import type { Env } from '../index'

type Session = {
  user: {
    id: string
    name: string
    email: string
    image: string | null
  }
  session: {
    id: string
    userId: string
    expiresAt: Date
  }
}

/** Middleware that attaches session to context if user is authenticated */
export const optionalAuth = createMiddleware<{
  Bindings: Env
  Variables: { session: Session | null }
}>(async (c, next) => {
  const auth = createAuth(c.env, c.req.raw)
  const sessionData = await auth.api.getSession({
    headers: c.req.raw.headers,
  })
  c.set('session', sessionData as Session | null)
  await next()
})

/** Middleware that requires authentication — returns 401 if not logged in */
export const requireAuth = createMiddleware<{
  Bindings: Env
  Variables: { session: Session }
}>(async (c, next) => {
  const auth = createAuth(c.env, c.req.raw)
  const sessionData = await auth.api.getSession({
    headers: c.req.raw.headers,
  })
  if (!sessionData) {
    return c.json({ error: 'Unauthorized' }, 401)
  }
  c.set('session', sessionData as Session)
  await next()
})
