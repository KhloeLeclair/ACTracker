import { Hono } from 'hono'
import { drizzle } from 'drizzle-orm/d1'
import { eq, and, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { optionalAuth, requireAuth } from '../middleware/auth'
import { userProfiles, villages, collectionEntries, user, friendships } from '../db/schema'
import { parseJson, slugSchema, isUniqueConstraintError } from '../lib/validate'
import type { Env } from '../index'

const slugParamSchema = z.string().min(3).max(32).regex(/^[a-zA-Z0-9_-]+$/)

export const shareRoutes = new Hono<{ Bindings: Env }>()

/** Get profile by share slug — respects privacy */
shareRoutes.get('/:slug', optionalAuth, async (c) => {
  const db = drizzle(c.env.DB)
  const slug = c.req.param('slug')
  if (!slugParamSchema.safeParse(slug).success) {
    return c.json({ error: 'Profile not found' }, 404)
  }
  const session = c.get('session')
  const requesterId = session?.user?.id ?? null

  const [profile] = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.shareSlug, slug))

  if (!profile) {
    return c.json({ error: 'Profile not found' }, 404)
  }

  const isOwner = requesterId === profile.id
  const privacy = profile.privacy ?? 0

  // Check privacy
  if (!isOwner && privacy === 2) {
    return c.json({ error: 'This profile is private' }, 403)
  }

  if (!isOwner && privacy === 1) {
    // Friends only — check friendship
    if (!requesterId) {
      return c.json({ error: 'This profile is friends only' }, 403)
    }
    const [friendship] = await db
      .select()
      .from(friendships)
      .where(and(
        eq(friendships.status, 'accepted'),
        or(
          and(eq(friendships.requesterId, requesterId), eq(friendships.recipientId, profile.id)),
          and(eq(friendships.requesterId, profile.id), eq(friendships.recipientId, requesterId)),
        ),
      ))
    if (!friendship) {
      return c.json({ error: 'This profile is friends only' }, 403)
    }
  }

  // Get user info
  const [userData] = await db
    .select({ name: user.name, image: user.image })
    .from(user)
    .where(eq(user.id, profile.id))

  // Get their villages
  const userVillages = await db
    .select()
    .from(villages)
    .where(eq(villages.userId, profile.id))

  // Get collection progress summary per category per village
  let progress: any[] = []
  if (userVillages.length > 0) {
    progress = await db
      .select({
        villageId: collectionEntries.villageId,
        category: collectionEntries.category,
        count: sql<number>`count(*)`,
      })
      .from(collectionEntries)
      .where(sql`${collectionEntries.villageId} IN (${sql.join(
        userVillages.map(v => sql`${v.id}`),
        sql`, `
      )})`)
      .groupBy(collectionEntries.villageId, collectionEntries.category)
  }

  return c.json({
    profile: {
      id: profile.id,
      displayName: profile.displayName ?? userData?.name,
      avatarUrl: profile.avatarUrl ?? userData?.image,
      shareSlug: profile.shareSlug,
    },
    villages: userVillages,
    progress,
  })
})

/** Set/update share slug for current user */
shareRoutes.put('/slug', requireAuth, async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const parsed = await parseJson(c, z.object({ slug: slugSchema }))
  if (!parsed.ok) return parsed.response
  const { slug } = parsed.data

  const now = new Date()
  try {
    await db
      .insert(userProfiles)
      .values({
        id: session.user.id,
        shareSlug: slug,
        displayName: session.user.name,
        avatarUrl: session.user.image,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userProfiles.id,
        set: { shareSlug: slug, updatedAt: now },
      })
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return c.json({ error: 'This username is already taken' }, 409)
    }
    throw err
  }

  return c.json({ slug })
})
