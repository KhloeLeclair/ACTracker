import { Hono } from 'hono'
import { drizzle } from 'drizzle-orm/d1'
import { eq, and, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth'
import { friendships, user, userProfiles, collectionEntries, villages } from '../db/schema'
import { newId } from '../lib/id'
import { parseJson, categorySchema, slugSchema } from '../lib/validate'
import type { Env } from '../index'

export const friendRoutes = new Hono<{ Bindings: Env }>()

friendRoutes.use('*', requireAuth)

const friendshipIdSchema = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/)

/** List all friends (accepted) and pending requests */
friendRoutes.get('/', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const userId = session.user.id

  const results = await db
    .select()
    .from(friendships)
    .where(or(
      eq(friendships.requesterId, userId),
      eq(friendships.recipientId, userId),
    ))

  const friendUserIds = results.map(f =>
    f.requesterId === userId ? f.recipientId : f.requesterId
  )

  if (friendUserIds.length === 0) {
    return c.json({ friends: [], pending: [] })
  }

  const users = await db
    .select({
      id: user.id,
      name: user.name,
      image: user.image,
      shareSlug: userProfiles.shareSlug,
      displayName: userProfiles.displayName,
    })
    .from(user)
    .leftJoin(userProfiles, eq(userProfiles.id, user.id))
    .where(sql`${user.id} IN (${sql.join(friendUserIds.map(id => sql`${id}`), sql`, `)})`)

  const userMap = new Map(users.map(u => [u.id, u]))

  const fallback = (friendId: string) => ({
    id: friendId,
    name: 'Unknown user',
    image: null,
    shareSlug: null,
    displayName: null,
  })

  const friends = results
    .filter(f => f.status === 'accepted')
    .map(f => {
      const friendId = f.requesterId === userId ? f.recipientId : f.requesterId
      return { friendship: f, user: userMap.get(friendId) ?? fallback(friendId) }
    })

  const pending = results
    .filter(f => f.status === 'pending')
    .map(f => {
      const friendId = f.requesterId === userId ? f.recipientId : f.requesterId
      return {
        friendship: f,
        user: userMap.get(friendId) ?? fallback(friendId),
        direction: f.requesterId === userId ? 'outgoing' : 'incoming',
      }
    })

  return c.json({ friends, pending })
})

/** Send a friend request (by share slug) */
friendRoutes.post('/request', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const parsed = await parseJson(c, z.object({ slug: slugSchema }))
  if (!parsed.ok) return parsed.response
  const { slug } = parsed.data

  const [profile] = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.shareSlug, slug))

  if (!profile) {
    return c.json({ error: 'User not found' }, 404)
  }

  if (profile.id === session.user.id) {
    return c.json({ error: 'Cannot friend yourself' }, 400)
  }

  const [existing] = await db
    .select()
    .from(friendships)
    .where(or(
      and(eq(friendships.requesterId, session.user.id), eq(friendships.recipientId, profile.id)),
      and(eq(friendships.requesterId, profile.id), eq(friendships.recipientId, session.user.id)),
    ))

  if (existing) {
    return c.json({ error: 'Friend request already exists' }, 409)
  }

  const friendship = {
    id: newId(),
    requesterId: session.user.id,
    recipientId: profile.id,
    status: 'pending' as const,
    createdAt: new Date(),
  }

  await db.insert(friendships).values(friendship)
  return c.json(friendship, 201)
})

/** Accept a friend request */
friendRoutes.post('/accept/:friendshipId', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const friendshipId = c.req.param('friendshipId')
  if (!friendshipIdSchema.safeParse(friendshipId).success) {
    return c.json({ error: 'Invalid friendship id' }, 400)
  }

  const [friendship] = await db
    .select()
    .from(friendships)
    .where(and(
      eq(friendships.id, friendshipId),
      eq(friendships.recipientId, session.user.id),
      eq(friendships.status, 'pending'),
    ))

  if (!friendship) {
    return c.json({ error: 'Pending friend request not found' }, 404)
  }

  const updated = await db
    .update(friendships)
    .set({ status: 'accepted' })
    .where(eq(friendships.id, friendshipId))
    .returning()

  return c.json(updated[0])
})

/** Decline or remove a friendship */
friendRoutes.delete('/:friendshipId', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const friendshipId = c.req.param('friendshipId')
  if (!friendshipIdSchema.safeParse(friendshipId).success) {
    return c.json({ error: 'Invalid friendship id' }, 400)
  }

  const [friendship] = await db
    .select()
    .from(friendships)
    .where(and(
      eq(friendships.id, friendshipId),
      or(
        eq(friendships.requesterId, session.user.id),
        eq(friendships.recipientId, session.user.id),
      ),
    ))

  if (!friendship) {
    return c.json({ error: 'Friendship not found' }, 404)
  }

  await db.delete(friendships).where(eq(friendships.id, friendshipId))
  return c.json({ ok: true })
})

/** Get a friend's villages (requires accepted friendship) */
friendRoutes.get('/villages/:friendUserId', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const friendUserId = c.req.param('friendUserId')

  const [friendship] = await db
    .select()
    .from(friendships)
    .where(and(
      eq(friendships.status, 'accepted'),
      or(
        and(eq(friendships.requesterId, session.user.id), eq(friendships.recipientId, friendUserId)),
        and(eq(friendships.requesterId, friendUserId), eq(friendships.recipientId, session.user.id)),
      ),
    ))

  if (!friendship) {
    return c.json({ error: 'Not friends with this user' }, 403)
  }

  const friendVillages = await db
    .select()
    .from(villages)
    .where(eq(villages.userId, friendUserId))

  return c.json(friendVillages)
})

const compareQuerySchema = z.object({
  category: categorySchema,
  villageId: z.string().min(1).max(64).optional(),
  friendVillageId: z.string().min(1).max(64).optional(),
})

/** Compare collections with a friend — what do they need that I have? */
friendRoutes.get('/compare/:friendUserId', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const friendUserId = c.req.param('friendUserId')
  const parsed = compareQuerySchema.safeParse(c.req.query())
  if (!parsed.success) return c.json({ error: 'Invalid query parameters' }, 400)
  const { category, villageId, friendVillageId } = parsed.data

  // Verify friendship
  const [friendship] = await db
    .select()
    .from(friendships)
    .where(and(
      eq(friendships.status, 'accepted'),
      or(
        and(eq(friendships.requesterId, session.user.id), eq(friendships.recipientId, friendUserId)),
        and(eq(friendships.requesterId, friendUserId), eq(friendships.recipientId, session.user.id)),
      ),
    ))

  if (!friendship) {
    return c.json({ error: 'Not friends with this user' }, 403)
  }

  // Only pull distinct item ids for both sides — we don't need full rows.
  const selectDistinct = (ownerId: string, scopedVillageId?: string) => {
    const conditions = [
      eq(collectionEntries.category, category),
      eq(villages.userId, ownerId),
    ]
    if (scopedVillageId) {
      conditions.push(eq(collectionEntries.villageId, scopedVillageId))
    }
    return db
      .selectDistinct({ itemId: collectionEntries.itemId })
      .from(collectionEntries)
      .innerJoin(villages, eq(collectionEntries.villageId, villages.id))
      .where(and(...conditions))
  }

  const [mine, theirs] = await Promise.all([
    selectDistinct(session.user.id, villageId),
    selectDistinct(friendUserId, friendVillageId),
  ])

  const myItems = new Set(mine.map(r => r.itemId))
  const friendItems = new Set(theirs.map(r => r.itemId))

  return c.json({
    iHaveTheyDont: [...myItems].filter(id => !friendItems.has(id)),
    theyHaveIDont: [...friendItems].filter(id => !myItems.has(id)),
    bothHave: [...myItems].filter(id => friendItems.has(id)),
  })
})
