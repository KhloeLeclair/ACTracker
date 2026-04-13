import { Hono } from 'hono'
import { drizzle } from 'drizzle-orm/d1'
import { eq, like, and, sql, inArray } from 'drizzle-orm'
import { items } from '../db/schema'
import { categorySchema, itemIdSchema } from '../lib/validate'
import type { Env } from '../index'

export const itemRoutes = new Hono<{ Bindings: Env }>()

/** List items by category, with optional search */
itemRoutes.get('/', async (c) => {
  const db = drizzle(c.env.DB)
  const rawCategory = c.req.query('category')
  const search = c.req.query('search')
  const limit = Math.min(Math.max(parseInt(c.req.query('limit') || '100'), 1), 500)
  const offset = Math.max(parseInt(c.req.query('offset') || '0'), 0)

  const categoryResult = categorySchema.safeParse(rawCategory)
  if (!categoryResult.success) {
    return c.json({ error: 'Valid category query parameter is required' }, 400)
  }
  const category = categoryResult.data

  let conditions = eq(items.category, category)
  if (search) {
    if (search.length > 100) {
      return c.json({ error: 'Search term too long' }, 400)
    }
    const escaped = search.replace(/[%_\\]/g, '\\$&')
    conditions = and(conditions, like(items.name, `%${escaped}%`))!
  }

  const results = await db
    .select()
    .from(items)
    .where(conditions)
    .limit(limit)
    .offset(offset)
    .orderBy(items.name)

  // Get total count for pagination
  const [countResult] = await db
    .select({ count: sql<number>`count(*)` })
    .from(items)
    .where(conditions)

  return c.json({
    items: results,
    total: countResult.count,
    limit,
    offset,
  })
})

/** Get category summary (counts per category) */
itemRoutes.get('/categories/summary', async (c) => {
  const db = drizzle(c.env.DB)

  const results = await db
    .select({
      category: items.category,
      count: sql<number>`count(*)`,
    })
    .from(items)
    .groupBy(items.category)
    .orderBy(items.category)

  return c.json(results)
})

/** Fetch specific items by ID */
itemRoutes.get('/by-ids', async (c) => {
  const db = drizzle(c.env.DB)
  const idsParam = c.req.query('ids')
  if (!idsParam) return c.json({ error: 'ids parameter is required' }, 400)

  const ids = idsParam.split(',').slice(0, 100).filter(id => itemIdSchema.safeParse(id).success)
  if (ids.length === 0) return c.json([])

  const results = await db
    .select()
    .from(items)
    .where(inArray(items.id, ids))

  return c.json(results)
})

/** Get all critters available in a given month for a hemisphere */
itemRoutes.get('/available', async (c) => {
  const db = drizzle(c.env.DB)
  const hemisphere = c.req.query('hemisphere')
  const monthStr = c.req.query('month')

  if (hemisphere !== 'north' && hemisphere !== 'south') {
    return c.json({ error: 'hemisphere must be "north" or "south"' }, 400)
  }

  const month = parseInt(monthStr || '')
  if (isNaN(month) || month < 1 || month > 12) {
    return c.json({ error: 'month must be between 1 and 12' }, 400)
  }

  const critterCategories = ['bug', 'fish', 'sea_creature']

  const allCritters = await db
    .select()
    .from(items)
    .where(inArray(items.category, critterCategories))

  const monthsKey = hemisphere === 'north' ? 'north_months' : 'south_months'

  const nextMonth = month === 12 ? 1 : month + 1
  const prevMonth = month === 1 ? 12 : month - 1

  const available: typeof allCritters = []
  const leavingSoon: string[] = []
  const newlyAvailable: string[] = []

  for (const item of allCritters) {
    const data = item.data as Record<string, unknown> | null
    if (!data) continue

    const months = data[monthsKey]
    if (!Array.isArray(months)) continue

    const isAvailable = months.includes(month)
    if (!isAvailable) continue

    available.push(item)

    const availableNext = months.includes(nextMonth)
    if (!availableNext) {
      leavingSoon.push(item.id)
    }

    const availablePrev = months.includes(prevMonth)
    if (!availablePrev) {
      newlyAvailable.push(item.id)
    }
  }

  return c.json({ items: available, leavingSoon, newlyAvailable })
})

/** Get a single item by ID */
itemRoutes.get('/:id', async (c) => {
  const db = drizzle(c.env.DB)
  const id = c.req.param('id')

  const [item] = await db
    .select()
    .from(items)
    .where(eq(items.id, id))

  if (!item) {
    return c.json({ error: 'Item not found' }, 404)
  }

  return c.json(item)
})
