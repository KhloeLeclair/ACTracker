import { Hono } from 'hono'
import { drizzle } from 'drizzle-orm/d1'
import { eq, and, or, like, inArray, sql } from 'drizzle-orm'
import { items, villages, user, userProfiles, friendships } from '../db/schema'
import { CATEGORIES } from '../lib/validate'
import { createAuth } from '../auth'
import type { Env } from '../index'

/**
 * Unified federated search.
 *
 * Query params:
 *   q             — required, 2–100 chars
 *   include       — comma-separated list of sections to include. Supported:
 *                   `items`, `villages`, `friends`. Defaults to `items`.
 *   categories    — comma-separated item categories. Defaults to all.
 *   itemLimit     — max items per response section. Default 30, cap 60.
 *   villageLimit  — max villages. Default 10, cap 30.
 *   friendLimit   — max friends. Default 10, cap 30.
 *
 * Response shape (missing sections are simply omitted):
 *   {
 *     items?: Array<GameItem>,
 *     villages?: Array<{ id, name, hemisphere, ownerId, ownerName, ownerImage, owned }>,
 *     friends?:  Array<{ id, name, image, shareSlug }>
 *   }
 *
 * `items` is unauthenticated (public reference data). `villages` and `friends`
 * require an authenticated session — unauthenticated callers just get items.
 */
export const searchRoutes = new Hono<{ Bindings: Env }>()

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n))
}

function escapeLike(s: string) {
  return s.replace(/[%_\\]/g, '\\$&')
}

searchRoutes.get('/', async (c) => {
  const db = drizzle(c.env.DB)
  const q = (c.req.query('q') ?? '').trim()
  if (q.length < 2) {
    return c.json({ error: 'q must be at least 2 characters' }, 400)
  }
  if (q.length > 100) {
    return c.json({ error: 'q too long' }, 400)
  }

  const include = (c.req.query('include') ?? 'items')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const wantItems = include.includes('items')
  const wantVillages = include.includes('villages')
  const wantFriends = include.includes('friends')

  const itemLimit = clamp(parseInt(c.req.query('itemLimit') || '30'), 1, 60)
  const villageLimit = clamp(parseInt(c.req.query('villageLimit') || '10'), 1, 30)
  const friendLimit = clamp(parseInt(c.req.query('friendLimit') || '10'), 1, 30)

  const categoriesParam = c.req.query('categories')
  let itemCategories: readonly string[] = CATEGORIES
  if (categoriesParam) {
    const requested = categoriesParam.split(',').map((s) => s.trim()).filter(Boolean)
    const valid = requested.filter((r) => (CATEGORIES as readonly string[]).includes(r))
    if (valid.length === 0) {
      return c.json({ error: 'No valid categories provided' }, 400)
    }
    itemCategories = valid
  }

  // Only resolve the session if we actually need auth-gated data. Skipping
  // this for items-only requests keeps the icon picker fast path cookie-free.
  let userId: string | null = null
  if (wantVillages || wantFriends) {
    try {
      const auth = createAuth(c.env, c.req.raw)
      const session = await auth.api.getSession({ headers: c.req.raw.headers })
      userId = session?.user?.id ?? null
    } catch {
      userId = null
    }
  }

  const needle = `%${escapeLike(q)}%`
  const response: Record<string, unknown> = {}

  // ── Items ──
  if (wantItems) {
    const rows = await db
      .select()
      .from(items)
      .where(and(inArray(items.category, itemCategories as string[]), like(items.name, needle)))
      .orderBy(items.name)
      .limit(itemLimit)
    response.items = rows
  }

  // ── Villages + Friends (auth-gated) ──
  if ((wantVillages || wantFriends) && userId) {
    // Pull accepted friends once — both sections need the set to scope results.
    const friendshipRows = await db
      .select()
      .from(friendships)
      .where(
        and(
          eq(friendships.status, 'accepted'),
          or(eq(friendships.requesterId, userId), eq(friendships.recipientId, userId)),
        ),
      )
    const friendIds = friendshipRows.map((f) =>
      f.requesterId === userId ? f.recipientId : f.requesterId,
    )
    const ownerIds = [userId, ...friendIds]

    if (wantVillages) {
      // Matches villages owned by the user or their accepted friends whose
      // name matches the query. Joined with owner profile so the client can
      // render the owner's name/avatar next to each result.
      const rows = await db
        .select({
          id: villages.id,
          name: villages.name,
          hemisphere: villages.hemisphere,
          flagPattern: villages.flagPattern,
          ownerId: villages.userId,
          ownerName: userProfiles.displayName,
          ownerImage: userProfiles.avatarUrl,
          ownerPrivacy: userProfiles.privacy,
          ownerUserName: user.name,
          ownerUserImage: user.image,
        })
        .from(villages)
        .leftJoin(userProfiles, eq(userProfiles.id, villages.userId))
        .leftJoin(user, eq(user.id, villages.userId))
        .where(
          and(
            inArray(villages.userId, ownerIds),
            like(villages.name, needle),
          ),
        )
        .orderBy(villages.name)
        .limit(villageLimit)

      response.villages = rows
        // Respect privacy: friends are fine since they're in ownerIds, but
        // filter out any row whose privacy accidentally became `private` (2).
        // Self villages always show regardless of their own privacy.
        .filter((r) => r.ownerId === userId || r.ownerPrivacy !== 2)
        .map((r) => ({
          id: r.id,
          name: r.name,
          hemisphere: r.hemisphere,
          flagPattern: r.flagPattern,
          ownerId: r.ownerId,
          ownerName: r.ownerName ?? r.ownerUserName ?? 'Unknown',
          ownerImage: r.ownerImage ?? r.ownerUserImage ?? null,
          owned: r.ownerId === userId,
        }))
    }

    if (wantFriends) {
      if (friendIds.length === 0) {
        response.friends = []
      } else {
        const rows = await db
          .select({
            id: user.id,
            name: user.name,
            image: user.image,
            shareSlug: userProfiles.shareSlug,
            displayName: userProfiles.displayName,
          })
          .from(user)
          .leftJoin(userProfiles, eq(userProfiles.id, user.id))
          .where(
            and(
              inArray(user.id, friendIds),
              or(like(user.name, needle), like(userProfiles.displayName, needle)),
            ),
          )
          .orderBy(sql`coalesce(${userProfiles.displayName}, ${user.name})`)
          .limit(friendLimit)

        response.friends = rows.map((r) => ({
          id: r.id,
          name: r.displayName ?? r.name,
          image: r.image,
          shareSlug: r.shareSlug,
        }))
      }
    }
  } else if (wantVillages || wantFriends) {
    // Unauthenticated caller asked for auth-gated sections — return empty
    // arrays so clients don't have to branch.
    if (wantVillages) response.villages = []
    if (wantFriends) response.friends = []
  }

  return c.json(response)
})
