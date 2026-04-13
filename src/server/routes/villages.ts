import { Hono } from 'hono'
import { drizzle } from 'drizzle-orm/d1'
import { eq, and } from 'drizzle-orm'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth'
import { villages } from '../db/schema'
import { newId } from '../lib/id'
import { parseJson, fireBroadcast, plainTextSchema } from '../lib/validate'
import type { Env } from '../index'

export const villageRoutes = new Hono<{ Bindings: Env }>()

villageRoutes.use('*', requireAuth)

const hemisphereSchema = z.enum(['north', 'south'])

const createVillageSchema = z.object({
  name: plainTextSchema(50),
  hemisphere: hemisphereSchema,
  nativeFruit: plainTextSchema(20).nullish(),
  weatherSeed: z.number().int().nullish(),
  flagPattern: z.string().max(8192).nullish(),
})

const updateVillageSchema = z.object({
  name: plainTextSchema(50).optional(),
  hemisphere: hemisphereSchema.optional(),
  nativeFruit: plainTextSchema(20).nullish(),
  weatherSeed: z.number().int().nullish(),
  flagPattern: z.string().max(8192).nullish(),
})

/** List all villages for the current user */
villageRoutes.get('/', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const results = await db
    .select()
    .from(villages)
    .where(eq(villages.userId, session.user.id))
  return c.json(results)
})

/** Create a new village */
villageRoutes.post('/', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const parsed = await parseJson(c, createVillageSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data

  const now = new Date()
  const village = {
    id: newId(),
    userId: session.user.id,
    name: body.name,
    hemisphere: body.hemisphere,
    nativeFruit: body.nativeFruit ?? null,
    weatherSeed: body.weatherSeed ?? null,
    flagPattern: body.flagPattern ?? null,
    createdAt: now,
    updatedAt: now,
  }

  await db.insert(villages).values(village)
  return c.json(village, 201)
})

/** Update a village */
villageRoutes.patch('/:id', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const id = c.req.param('id')
  const parsed = await parseJson(c, updateVillageSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data

  const [existing] = await db
    .select()
    .from(villages)
    .where(and(eq(villages.id, id), eq(villages.userId, session.user.id)))

  if (!existing) {
    return c.json({ error: 'Village not found' }, 404)
  }

  const updated = await db
    .update(villages)
    .set({
      ...(body.name !== undefined && { name: body.name }),
      ...(body.hemisphere !== undefined && { hemisphere: body.hemisphere }),
      ...(body.nativeFruit !== undefined && { nativeFruit: body.nativeFruit }),
      ...(body.weatherSeed !== undefined && { weatherSeed: body.weatherSeed }),
      ...(body.flagPattern !== undefined && { flagPattern: body.flagPattern }),
      updatedAt: new Date(),
    })
    .where(and(eq(villages.id, id), eq(villages.userId, session.user.id)))
    .returning()

  fireBroadcast(c, session.user.id, {
    type: 'village_update',
    villageId: id,
    village: updated[0],
  })

  return c.json(updated[0])
})

/** Delete a village */
villageRoutes.delete('/:id', async (c) => {
  const db = drizzle(c.env.DB)
  const session = c.get('session')
  const id = c.req.param('id')

  const [existing] = await db
    .select()
    .from(villages)
    .where(and(eq(villages.id, id), eq(villages.userId, session.user.id)))

  if (!existing) {
    return c.json({ error: 'Village not found' }, 404)
  }

  await db.delete(villages).where(and(eq(villages.id, id), eq(villages.userId, session.user.id)))

  fireBroadcast(c, session.user.id, {
    type: 'village_delete',
    villageId: id,
  })

  return c.json({ ok: true })
})
