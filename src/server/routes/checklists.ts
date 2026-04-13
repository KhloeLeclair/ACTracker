import { Hono } from 'hono'
import { drizzle } from 'drizzle-orm/d1'
import { eq, and } from 'drizzle-orm'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth'
import { checklists, checklistCompletions, villages, userProfiles } from '../db/schema'
import { newId } from '../lib/id'
import { parseJson, fireBroadcast, plainTextSchema, itemIdSchema } from '../lib/validate'
import type { Env } from '../index'

export const checklistRoutes = new Hono<{ Bindings: Env }>()

checklistRoutes.use('*', requireAuth)

const checklistCategorySchema = z.enum(['daily', 'weekly', 'ongoing'])

const addChecklistSchema = z.object({
  label: plainTextSchema(100),
  category: checklistCategorySchema.optional(),
  icon: itemIdSchema.nullish(),
})

const updateChecklistSchema = z.object({
  label: plainTextSchema(100).optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
  active: z.boolean().optional(),
  category: checklistCategorySchema.optional(),
  icon: itemIdSchema.nullish(),
})

const toggleSchema = z.object({
  checklistId: z.string().min(1).max(64),
  subItemId: z.string().min(1).max(64).optional(),
})

/** Get the current game date in the user's local timezone.
 *  AC:NH's in-game day rolls over at 5 AM local time, so any real time before
 *  5 AM is still "yesterday" in game-date terms. */
function getGameDate(timezone: string | null): string {
  // Defensively fall back to UTC on unknown/invalid zones — the profile
  // endpoint already rejects bad zones, but older rows may exist.
  let tz = timezone || 'UTC'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
  } catch {
    tz = 'UTC'
  }
  const now = new Date()
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(now)

  const get = (type: string) => parts.find(p => p.type === type)?.value ?? ''
  const year = get('year')
  const month = get('month')
  const day = get('day')
  const hourRaw = get('hour')
  const hour = parseInt(hourRaw === '24' ? '0' : hourRaw, 10)

  if (hour < 5) {
    const d = new Date(`${year}-${month}-${day}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() - 1)
    return d.toISOString().slice(0, 10)
  }
  return `${year}-${month}-${day}`
}

async function getUserTimezone(db: ReturnType<typeof drizzle>, userId: string): Promise<string | null> {
  const [profile] = await db
    .select({ timezone: userProfiles.timezone })
    .from(userProfiles)
    .where(eq(userProfiles.id, userId))
  return profile?.timezone ?? null
}

const DEFAULT_TEMPLATES = [
  { label: 'Talk to Villagers', category: 'daily', taskType: 'villager_talk', sortOrder: 0 },
  { label: 'Check Nook\'s Cranny', category: 'daily', taskType: 'builtin', sortOrder: 10 },
  { label: 'Use Nook Stop', category: 'daily', taskType: 'builtin', sortOrder: 15 },
  { label: 'Check Able Sisters', category: 'daily', taskType: 'builtin', sortOrder: 20 },
  { label: 'Talk to Sabel', category: 'daily', taskType: 'builtin', sortOrder: 30 },
  { label: 'Collect Scallop and talk to Pascal', category: 'daily', taskType: 'builtin', sortOrder: 32 },
  { label: 'Talk to Katrina', category: 'daily', taskType: 'builtin', sortOrder: 35 },
  { label: 'Get coffee', category: 'daily', taskType: 'builtin', sortOrder: 40 },
  { label: 'Boat tour with Kapp\'n', category: 'daily', taskType: 'builtin', sortOrder: 45 },
  { label: 'Fossil 1', category: 'daily', taskType: 'builtin', sortOrder: 50 },
  { label: 'Fossil 2', category: 'daily', taskType: 'builtin', sortOrder: 51 },
  { label: 'Fossil 3', category: 'daily', taskType: 'builtin', sortOrder: 52 },
  { label: 'Fossil 4', category: 'daily', taskType: 'builtin', sortOrder: 53 },
  { label: 'Hit rocks', category: 'daily', taskType: 'builtin', sortOrder: 60 },
  { label: 'Find message bottle', category: 'daily', taskType: 'builtin', sortOrder: 70 },
  { label: 'Shake trees', category: 'daily', taskType: 'builtin', sortOrder: 80 },
  { label: 'Money tree spot', category: 'daily', taskType: 'builtin', sortOrder: 90 },
  { label: 'Water Produce', category: 'daily', taskType: 'builtin', sortOrder: 95 },
  { label: 'Buy turnips', category: 'weekly', taskType: 'builtin', sortOrder: 200 },
  { label: 'Visit Harv\'s island', category: 'weekly', taskType: 'builtin', sortOrder: 210 },
  { label: 'Attend K.K. concert', category: 'weekly', taskType: 'builtin', sortOrder: 220 },
]

async function syncTemplates(db: ReturnType<typeof drizzle>, villageId: string, existingLabels: Set<string>): Promise<boolean> {
  const missing = DEFAULT_TEMPLATES.filter(t => !existingLabels.has(t.label))
  if (missing.length === 0) return false
  const now = new Date()
  for (const tmpl of missing) {
    await db.insert(checklists).values({
      id: newId(),
      villageId,
      label: tmpl.label,
      category: tmpl.category,
      taskType: tmpl.taskType,
      sortOrder: tmpl.sortOrder,
      active: true,
      createdAt: now,
    })
  }
  return true
}

/** Get checklists for a village, with today's completion status */
checklistRoutes.get('/:villageId', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const villageId = c.req.param('villageId')

  const [village] = await db
    .select()
    .from(villages)
    .where(and(eq(villages.id, villageId), eq(villages.userId, session.user.id)))

  if (!village) {
    return c.json({ error: 'Village not found' }, 404)
  }

  const [timezone, initialItems] = await Promise.all([
    getUserTimezone(db, session.user.id),
    db.select().from(checklists).where(eq(checklists.villageId, villageId)),
  ])

  const gameDate = getGameDate(timezone)

  let items = initialItems
  const existingLabels = new Set(items.map(i => i.label))
  const inserted = await syncTemplates(db, villageId, existingLabels)
  if (inserted) {
    items = await db.select().from(checklists).where(eq(checklists.villageId, villageId))
  }

  const completions = await db
    .select()
    .from(checklistCompletions)
    .where(eq(checklistCompletions.completedDate, gameDate))

  const completionSet = new Set(
    completions.map(c => `${c.checklistId}:${c.subItemId ?? ''}`)
  )

  for (const item of items) {
    if (item.category === 'ongoing' && item.completedAt != null) {
      completionSet.add(`${item.id}:`)
    }
  }

  return c.json({
    gameDate,
    checklists: items.sort((a, b) => a.sortOrder - b.sortOrder),
    completions: completionSet.size,
    completedKeys: [...completionSet],
  })
})

/** Toggle a checklist item completion for today */
checklistRoutes.post('/:villageId/toggle', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const villageId = c.req.param('villageId')
  const parsed = await parseJson(c, toggleSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data

  const timezone = await getUserTimezone(db, session.user.id)
  const gameDate = getGameDate(timezone)

  const [village] = await db
    .select()
    .from(villages)
    .where(and(eq(villages.id, villageId), eq(villages.userId, session.user.id)))

  if (!village) {
    return c.json({ error: 'Village not found' }, 404)
  }

  const [checklist] = await db
    .select()
    .from(checklists)
    .where(and(eq(checklists.id, body.checklistId), eq(checklists.villageId, villageId)))

  if (!checklist) {
    return c.json({ error: 'Checklist not found' }, 404)
  }

  let completed: boolean

  if (checklist.category === 'ongoing') {
    const next = checklist.completedAt ? null : new Date()
    await db
      .update(checklists)
      .set({ completedAt: next })
      .where(eq(checklists.id, checklist.id))
    completed = next !== null
  } else {
    const existing = await db
      .select()
      .from(checklistCompletions)
      .where(and(
        eq(checklistCompletions.checklistId, body.checklistId),
        eq(checklistCompletions.completedDate, gameDate),
      ))

    const match = existing.find(e => {
      const storedSub = e.subItemId ?? null
      const requestSub = body.subItemId ?? null
      return storedSub === requestSub
    })

    if (match) {
      await db.delete(checklistCompletions).where(eq(checklistCompletions.id, match.id))
      completed = false
    } else {
      await db.insert(checklistCompletions).values({
        id: newId(),
        checklistId: body.checklistId,
        subItemId: body.subItemId ?? null,
        completedDate: gameDate,
        completedAt: new Date(),
      })
      completed = true
    }
  }

  fireBroadcast(c, session.user.id, {
    type: 'checklist_toggle',
    villageId,
    checklistId: body.checklistId,
    subItemId: body.subItemId ?? null,
    completed,
  })

  return c.json({ completed })
})

/** Add a custom checklist item */
checklistRoutes.post('/:villageId', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const villageId = c.req.param('villageId')
  const parsed = await parseJson(c, addChecklistSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data

  const [village] = await db
    .select()
    .from(villages)
    .where(and(eq(villages.id, villageId), eq(villages.userId, session.user.id)))

  if (!village) {
    return c.json({ error: 'Village not found' }, 404)
  }

  const existing = await db
    .select()
    .from(checklists)
    .where(eq(checklists.villageId, villageId))

  const maxSort = Math.max(0, ...existing.map(c => c.sortOrder))

  const item = {
    id: newId(),
    villageId,
    label: body.label,
    category: body.category ?? 'daily',
    taskType: 'custom' as const,
    sortOrder: maxSort + 1,
    active: true,
    icon: body.icon ?? null,
    completedAt: null,
    createdAt: new Date(),
  }

  await db.insert(checklists).values(item)

  fireBroadcast(c, session.user.id, {
    type: 'checklist_add',
    villageId,
    checklist: item,
  })

  return c.json(item, 201)
})

/** Update a checklist item (rename, reorder, category, active, icon) */
checklistRoutes.patch('/:villageId/:checklistId', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const villageId = c.req.param('villageId')
  const checklistId = c.req.param('checklistId')
  const parsed = await parseJson(c, updateChecklistSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data

  const [village] = await db
    .select()
    .from(villages)
    .where(and(eq(villages.id, villageId), eq(villages.userId, session.user.id)))

  if (!village) {
    return c.json({ error: 'Village not found' }, 404)
  }

  const updated = await db
    .update(checklists)
    .set({
      ...(body.label !== undefined && { label: body.label }),
      ...(body.sortOrder !== undefined && { sortOrder: body.sortOrder }),
      ...(body.active !== undefined && { active: body.active }),
      ...(body.category !== undefined && { category: body.category }),
      ...(body.icon !== undefined && { icon: body.icon }),
    })
    .where(and(eq(checklists.id, checklistId), eq(checklists.villageId, villageId)))
    .returning()

  fireBroadcast(c, session.user.id, {
    type: 'checklist_update',
    villageId,
    checklistId,
    changes: body,
  })

  return c.json(updated[0])
})

/** Delete a checklist item */
checklistRoutes.delete('/:villageId/:checklistId', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const villageId = c.req.param('villageId')
  const checklistId = c.req.param('checklistId')

  const [village] = await db
    .select()
    .from(villages)
    .where(and(eq(villages.id, villageId), eq(villages.userId, session.user.id)))

  if (!village) {
    return c.json({ error: 'Village not found' }, 404)
  }

  await db.delete(checklistCompletions).where(eq(checklistCompletions.checklistId, checklistId))
  await db.delete(checklists).where(eq(checklists.id, checklistId))

  fireBroadcast(c, session.user.id, {
    type: 'checklist_delete',
    villageId,
    checklistId,
  })

  return c.json({ ok: true })
})
