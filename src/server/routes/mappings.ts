import { Hono } from 'hono'
import { drizzle } from 'drizzle-orm/d1'
import { items } from '../db/schema'
import type { Env } from '../index'

export const mappingRoutes = new Hono<{ Bindings: Env }>()

interface MappingEntry {
  id: string
  name: string
  category: string
}

/**
 * GET /api/mappings/save-ids
 *
 * Returns compact mapping tables for each category, keyed by the
 * internal game ID used in save files. Cacheable.
 */
mappingRoutes.get('/save-ids', async (c) => {
  const db = drizzle(c.env.DB)

  const allItems = await db
    .select({
      id: items.id,
      category: items.category,
      name: items.name,
      data: items.data,
    })
    .from(items)

  // Separate mapping tables per category
  const museumItems: Record<string, MappingEntry> = {}     // internalId → entry (fossils, art, bugs, fish, sea creatures)
  const catalogItems: Record<string, MappingEntry> = {}    // internalId → entry (furniture, clothing, wallpaper, etc.)
  const recipes: Record<string, MappingEntry> = {}         // internalId → entry (bitmap index in save)
  const reactions: Record<string, MappingEntry> = {}       // internalId → entry
  const achievements: Record<string, MappingEntry> = {}    // internalId → entry
  const songs: Record<string, MappingEntry> = {}           // internalId → entry
  const villagers: Record<string, MappingEntry> = {}       // filename → entry

  // Categories that go into the museum
  const museumCategories = new Set(['fossil', 'art', 'bug', 'fish', 'sea_creature'])
  // Categories that go into the catalog
  const catalogCategories = new Set(['furniture', 'clothing', 'wallpaper', 'flooring', 'rug', 'tool', 'photo', 'poster', 'gyroid'])

  for (const item of allItems) {
    const data = item.data as Record<string, unknown> | null
    if (!data) continue

    const entry: MappingEntry = { id: item.id, name: item.name, category: item.category }
    const internalId = data.internalId

    if (item.category === 'villager') {
      if (data.filename) villagers[String(data.filename)] = entry
    } else if (item.category === 'recipe') {
      if (internalId != null && internalId !== 'NA') recipes[String(internalId)] = entry
    } else if (item.category === 'reaction') {
      // Key by lowercased name — we'll map from save enum names on the client
      reactions[item.name.toLowerCase().replace(/[^a-z]/g, '')] = entry
    } else if (item.category === 'achievement') {
      if (internalId != null && internalId !== 'NA') achievements[String(internalId)] = entry
    } else if (item.category === 'song') {
      if (internalId != null && internalId !== 'NA') songs[String(internalId)] = entry
    } else if (museumCategories.has(item.category)) {
      if (internalId != null && internalId !== 'NA') museumItems[String(internalId)] = entry
    } else if (catalogCategories.has(item.category)) {
      if (internalId != null && internalId !== 'NA') catalogItems[String(internalId)] = entry
    }
  }

  c.header('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800')

  return c.json({
    villagers,
    museumItems,
    catalogItems,
    recipes,
    reactions,
    achievements,
    songs,
  })
})
