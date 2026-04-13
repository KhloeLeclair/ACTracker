import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { createAuth } from './auth'
import { villageRoutes } from './routes/villages'
import { collectionRoutes } from './routes/collections'
import { itemRoutes } from './routes/items'
import { friendRoutes } from './routes/friends'
import { shareRoutes } from './routes/share'
import { mappingRoutes } from './routes/mappings'
import { profileRoutes } from './routes/profile'
import { checklistRoutes } from './routes/checklists'
import { turnipRoutes } from './routes/turnips'
import { searchRoutes } from './routes/search'
import { drizzle } from 'drizzle-orm/d1'
import { eq } from 'drizzle-orm'
import { userProfiles, villages, user } from './db/schema'
import { isCrawler, renderWithMeta } from './lib/og-meta'

export interface Env {
  DB: D1Database
  LIVE_SESSION: DurableObjectNamespace
  ASSETS: Fetcher
  BASE_URL: string
  BETTER_AUTH_SECRET: string
  DISCORD_CLIENT_ID: string
  DISCORD_CLIENT_SECRET: string
  ENVIRONMENT: string
}

const app = new Hono<{ Bindings: Env }>()

// Middleware — CORS restricted to BASE_URL origin. Resolved per-request because
// env bindings aren't available at module init time, but the cors() factory is
// invoked once per request with a stable origin string.
app.use('*', (c, next) => {
  let allowedOrigin = '*'
  try {
    if (c.env.BASE_URL) allowedOrigin = new URL(c.env.BASE_URL).origin
  } catch {
    // BASE_URL misconfigured — fall through to wildcard so the app still serves.
    console.error('[cors] Invalid BASE_URL:', c.env.BASE_URL)
  }
  return cors({
    origin: allowedOrigin,
    credentials: allowedOrigin !== '*',
  })(c, next)
})

// Health check
app.get('/api/health', (c) => {
  return c.json({ status: 'ok', timestamp: Date.now() })
})

// Better Auth handles its own routing under /api/auth/*
app.all('/api/auth/*', (c) => {
  const auth = createAuth(c.env, c.req.raw)
  return auth.handler(c.req.raw)
})

// WebSocket upgrade — auth here, then forward to the shared live DO.
app.get('/api/ws', async (c) => {
  if (c.req.header('Upgrade') !== 'websocket') {
    return c.json({ error: 'Expected WebSocket upgrade' }, 426)
  }
  const auth = createAuth(c.env, c.req.raw)
  const session = await auth.api.getSession({ headers: c.req.raw.headers })
  if (!session?.user?.id) {
    return c.json({ error: 'Unauthorized' }, 401)
  }
  const id = c.env.LIVE_SESSION.idFromName('live')
  const stub = c.env.LIVE_SESSION.get(id)
  const headers = new Headers(c.req.raw.headers)
  headers.set('X-User-Id', session.user.id)
  return stub.fetch(new Request(new URL('/connect', c.req.url), {
    method: 'POST',
    headers,
  }))
})

// API routes
app.route('/api/villages', villageRoutes)
app.route('/api/collections', collectionRoutes)
app.route('/api/items', itemRoutes)
app.route('/api/friends', friendRoutes)
app.route('/api/share', shareRoutes)
app.route('/api/mappings', mappingRoutes)
app.route('/api/profile', profileRoutes)
app.route('/api/checklists', checklistRoutes)
app.route('/api/turnips', turnipRoutes)
app.route('/api/search', searchRoutes)

// ── OG/meta tag injection for SPA routes ──
// Real users get the plain SPA shell; crawlers get meta tags populated with
// actual page data so link previews (Discord, Slack, Twitter) show useful info.

/** Shared profile page — /u/:slug */
app.get('/u/:slug', async (c) => {
  if (!isCrawler(c.req.header('User-Agent'))) {
    return c.env.ASSETS.fetch(c.req.raw)
  }

  const slug = c.req.param('slug')
  const db = drizzle(c.env.DB)

  try {
    const [row] = await db
      .select({
        id: userProfiles.id,
        displayName: userProfiles.displayName,
        avatarUrl: userProfiles.avatarUrl,
        privacy: userProfiles.privacy,
        userName: user.name,
        userImage: user.image,
      })
      .from(userProfiles)
      .leftJoin(user, eq(user.id, userProfiles.id))
      .where(eq(userProfiles.shareSlug, slug))

    // Private or missing — fall back to the site-level shell (no data leak)
    if (!row || row.privacy === 2) {
      return c.env.ASSETS.fetch(c.req.raw)
    }

    const name = row.displayName ?? row.userName ?? slug
    const image = row.avatarUrl ?? row.userName ?? undefined
    return renderWithMeta(c.env, c.req.raw, {
      title: `${name} — ACTracker`,
      description: `View ${name}'s Animal Crossing: New Horizons collection on ACTracker.`,
      image: row.avatarUrl ?? row.userImage ?? undefined,
      url: c.req.url,
      type: 'profile',
    })
  } catch {
    return c.env.ASSETS.fetch(c.req.raw)
  }
})

/** Village profile page — /v/:villageId (and /v/:villageId/collection/:category) */
async function villageMetaHandler(c: any) {
  if (!isCrawler(c.req.header('User-Agent'))) {
    return c.env.ASSETS.fetch(c.req.raw)
  }

  const villageId = c.req.param('villageId')
  const db = drizzle(c.env.DB)

  try {
    const [row] = await db
      .select({
        id: villages.id,
        name: villages.name,
        hemisphere: villages.hemisphere,
        nativeFruit: villages.nativeFruit,
        ownerId: villages.userId,
        ownerPrivacy: userProfiles.privacy,
        ownerName: userProfiles.displayName,
        ownerAvatar: userProfiles.avatarUrl,
      })
      .from(villages)
      .leftJoin(userProfiles, eq(userProfiles.id, villages.userId))
      .where(eq(villages.id, villageId))

    // Private owner or missing village — serve the plain shell
    if (!row || row.ownerPrivacy === 2) {
      return c.env.ASSETS.fetch(c.req.raw)
    }

    const ownerName = row.ownerName ?? 'an islander'
    const hemi = row.hemisphere === 'north' ? 'Northern' : 'Southern'
    const parts = [`${hemi} hemisphere`]
    if (row.nativeFruit) parts.push(`${row.nativeFruit} island`)

    return renderWithMeta(c.env, c.req.raw, {
      title: `${row.name} — ACTracker`,
      description: `${ownerName}'s island on ACTracker · ${parts.join(' · ')}.`,
      image: row.ownerAvatar ?? undefined,
      url: c.req.url,
      type: 'article',
    })
  } catch {
    return c.env.ASSETS.fetch(c.req.raw)
  }
}

app.get('/v/:villageId', villageMetaHandler)
app.get('/v/:villageId/collection/:category', villageMetaHandler)

export default app

// Durable Object for live updates via hibernatable WebSocket
export { LiveSession } from './durable-objects/live-session'
