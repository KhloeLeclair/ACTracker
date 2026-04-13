import { Hono } from 'hono'
import { drizzle } from 'drizzle-orm/d1'
import { eq, like, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth'
import { userProfiles, villages, collectionEntries, friendships, checklists, checklistCompletions, session as sessionSchema, account, user as userSchema } from '../db/schema'
import {
  parseJson, plainTextSchema, slugSchema, timezoneSchema, isUniqueConstraintError,
} from '../lib/validate'
import type { Env } from '../index'

const dashboardLayoutSchema = z
  .object({
    items: z
      .array(
        z.object({
          id: z.string().min(1).max(64),
          hidden: z.boolean().optional(),
        }),
      )
      .max(32),
  })
  .nullable()

const updateProfileSchema = z.object({
  displayName: plainTextSchema(100).optional(),
  shareSlug: slugSchema.nullish(),
  privacy: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
  timezone: timezoneSchema.nullish(),
  dashboardLayout: dashboardLayoutSchema.optional(),
})

/** Generate a unique slug from a display name */
async function generateUniqueSlug(db: ReturnType<typeof drizzle>, baseName: string): Promise<string> {
  let base = baseName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24)

  // Enforce minimum length
  if (base.length < 5) {
    base = base.padEnd(5, '0')
  }

  // Check if base slug is available
  const [existing] = await db
    .select({ id: userProfiles.id })
    .from(userProfiles)
    .where(eq(userProfiles.shareSlug, base))

  if (!existing) return base

  // Find all existing slugs with this base prefix in one query
  const allSlugs = await db
    .select({ slug: userProfiles.shareSlug })
    .from(userProfiles)
    .where(like(userProfiles.shareSlug, `${base}-%`))

  const usedNumbers = new Set(
    allSlugs
      .map(row => {
        const suffix = row.slug?.slice(base.length + 1)
        const num = parseInt(suffix ?? '', 10)
        return isNaN(num) ? -1 : num
      })
      .filter(n => n >= 0)
  )

  let i = 2
  while (usedNumbers.has(i)) i++
  return `${base}-${i}`
}

export const profileRoutes = new Hono<{ Bindings: Env }>()

profileRoutes.use('*', requireAuth)

/** Get the current user's profile — auto-creates on first access */
profileRoutes.get('/', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')

  let [profile] = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.id, session.user.id))

  if (!profile) {
    // Auto-create profile with a unique slug from their name
    const slug = await generateUniqueSlug(db, session.user.name)
    const now = new Date()
    const [created] = await db
      .insert(userProfiles)
      .values({
        id: session.user.id,
        displayName: session.user.name,
        avatarUrl: session.user.image,
        shareSlug: slug,
        privacy: 0,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
    profile = created
  }

  return c.json(profile)
})

/** Update the current user's profile */
profileRoutes.patch('/', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const parsed = await parseJson(c, updateProfileSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data

  const now = new Date()

  try {
    // Upsert
    const [existing] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.id, session.user.id))

    if (existing) {
      const updated = await db
        .update(userProfiles)
        .set({
          ...(body.displayName !== undefined && { displayName: body.displayName }),
          ...(body.shareSlug !== undefined && { shareSlug: body.shareSlug }),
          ...(body.privacy !== undefined && { privacy: body.privacy }),
          ...(body.timezone !== undefined && { timezone: body.timezone }),
          ...(body.dashboardLayout !== undefined && { dashboardLayout: body.dashboardLayout }),
          updatedAt: now,
        })
        .where(eq(userProfiles.id, session.user.id))
        .returning()
      return c.json(updated[0])
    } else {
      const created = await db
        .insert(userProfiles)
        .values({
          id: session.user.id,
          displayName: body.displayName ?? session.user.name,
          avatarUrl: session.user.image,
          shareSlug: body.shareSlug ?? null,
          privacy: body.privacy ?? 0,
          timezone: body.timezone ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
      return c.json(created[0])
    }
  } catch (err) {
    // Slug uniqueness is enforced by a UNIQUE index — surface a friendly 409
    // instead of a 500 when another user grabbed it between check and write.
    if (isUniqueConstraintError(err)) {
      return c.json({ error: 'This username is already taken' }, 409)
    }
    throw err
  }
})

/** Delete the current user's account and all associated data */
profileRoutes.delete('/', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const userId = session.user.id

  // Delete all collection entries, checklists, and completions for user's villages
  const userVillages = await db
    .select({ id: villages.id })
    .from(villages)
    .where(eq(villages.userId, userId))

  if (userVillages.length > 0) {
    const villageIds = userVillages.map(v => v.id)
    await db.delete(collectionEntries).where(inArray(collectionEntries.villageId, villageIds))
    await db.delete(checklistCompletions).where(
      inArray(checklistCompletions.checklistId,
        db.select({ id: checklists.id }).from(checklists).where(inArray(checklists.villageId, villageIds))
      )
    )
    await db.delete(checklists).where(inArray(checklists.villageId, villageIds))
  }

  // Delete villages
  await db.delete(villages).where(eq(villages.userId, userId))

  // Delete friendships
  await db.delete(friendships).where(eq(friendships.requesterId, userId))
  await db.delete(friendships).where(eq(friendships.recipientId, userId))

  // Delete profile
  await db.delete(userProfiles).where(eq(userProfiles.id, userId))

  // Delete Better Auth records
  await db.delete(sessionSchema).where(eq(sessionSchema.userId, userId))
  await db.delete(account).where(eq(account.userId, userId))
  await db.delete(userSchema).where(eq(userSchema.id, userId))

  return c.json({ ok: true })
})
