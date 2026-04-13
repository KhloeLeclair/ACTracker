/**
 * Maps save data from tsacnhsaves to our database item IDs.
 */

import { mappings, type SaveIdMappings } from '@/lib/api'
import { readCache, writeCache } from '@/lib/persistent-cache'
import {
  getDonatedItemIds,
  getKnownRecipes,
  getLearnedReactions,
  getCataloguedItems,
  getCompletedMilestones,
  getAchievementDefinition,
  Reaction,
  type HorizonSaveData,
  type PlayerData,
} from 'tsacnhsaves'

// ── Cached mapping table ──
// Static reference data — safe to persist across reloads. Bump MAPPING_VERSION
// on schema changes so stale blobs get invalidated.

const MAPPING_CACHE_KEY = 'save-id-mappings'
const MAPPING_VERSION = 1
const MAPPING_TTL = 7 * 24 * 60 * 60 * 1000

let cachedMappings: SaveIdMappings | null = readCache<SaveIdMappings>(MAPPING_CACHE_KEY, MAPPING_VERSION)

async function getMappings(): Promise<SaveIdMappings> {
  if (cachedMappings) return cachedMappings
  cachedMappings = await mappings.saveIds()
  writeCache(MAPPING_CACHE_KEY, MAPPING_VERSION, cachedMappings, MAPPING_TTL)
  return cachedMappings
}

// ── Types ──

export interface MappedItem {
  id: string
  name: string
  category: string
}

export interface MappedAchievement {
  id: string
  name: string
  category: string
  count: number
  totalTiers: number
  tiersCompleted: number
  completedTiers: number[]
}

export interface MappedImportResult {
  villagers: MappedItem[]
  museumDonations: MappedItem[]
  recipesKnown: MappedItem[]
  catalogItems: MappedItem[]
  reactions: MappedItem[]
  achievements: MappedAchievement[]
  unmappedMuseum: number[]
  unmappedRecipes: number[]
  unmappedCatalog: number[]
}

/** Map save data to our database items */
export async function mapImportResult(
  save: HorizonSaveData,
  player: PlayerData,
): Promise<MappedImportResult> {
  const m = await getMappings()

  // ── Villagers ──
  const SPECIES_PREFIX: Record<number, string> = {
    0: 'ant', 1: 'bea', 2: 'brd', 3: 'bul', 4: 'cat',
    5: 'cbr', 6: 'chn', 7: 'cow', 8: 'crd', 9: 'der',
    10: 'dog', 11: 'duk', 12: 'elp', 13: 'flg', 14: 'goa',
    15: 'gor', 16: 'ham', 17: 'hip', 18: 'hrs', 19: 'kal',
    20: 'kgr', 21: 'lon', 22: 'mnk', 23: 'mus', 24: 'ocp',
    25: 'ost', 26: 'pbr', 27: 'pgn', 28: 'pig', 29: 'rbt',
    30: 'rhn', 31: 'shp', 32: 'squ', 33: 'tig', 34: 'wol',
  }
  const villagers: MappedItem[] = []
  for (const v of save.villagers) {
    if (v.species === 35) continue
    const prefix = SPECIES_PREFIX[v.species]
    if (!prefix) continue
    const filename = `${prefix}${String(v.variant).padStart(2, '0')}`
    const match = m.villagers[filename]
    if (match) villagers.push(match)
  }

  // ── Museum donations ──
  const museumDonations: MappedItem[] = []
  const unmappedMuseum: number[] = []
  for (const itemId of getDonatedItemIds(save.museum)) {
    const match = m.museumItems[String(itemId)]
    if (match) {
      museumDonations.push(match)
    } else {
      unmappedMuseum.push(itemId)
    }
  }

  // ── Recipes ──
  const knownRecipeIds = getKnownRecipes(player.recipes, player.personalOffsets.maxRecipeID)
  console.log(`[save-import] Recipes: ${knownRecipeIds.size} known, first 10: ${[...knownRecipeIds].slice(0, 10).join(', ')}`)
  console.log(`[save-import] Recipe mapping keys (first 10): ${Object.keys(m.recipes).slice(0, 10).join(', ')}`)

  const recipesKnown: MappedItem[] = []
  const unmappedRecipes: number[] = []
  for (const recipeId of knownRecipeIds) {
    const match = m.recipes[String(recipeId)]
    if (match) {
      recipesKnown.push(match)
    } else {
      unmappedRecipes.push(recipeId)
    }
  }
  console.log(`[save-import] Recipes mapped: ${recipesKnown.length}, unmapped: ${unmappedRecipes.length}`)

  // ── Catalog ──
  const catalogItemIds = getCataloguedItems(
    player.personal.data,
    player.personalOffsets.itemCollectBit,
    15000
  )
  const catalogItems: MappedItem[] = []
  const unmappedCatalog: number[] = []
  for (const itemId of catalogItemIds) {
    const match = m.catalogItems[String(itemId)]
      ?? m.songs[String(itemId)]
      ?? m.museumItems[String(itemId)]
    if (match) {
      catalogItems.push(match)
    } else {
      unmappedCatalog.push(itemId)
    }
  }
  // Deduplicate
  const seenCatalog = new Set<string>()
  const uniqueCatalog = catalogItems.filter(item => {
    if (seenCatalog.has(item.id)) return false
    seenCatalog.add(item.id)
    return true
  })

  // ── Reactions ──
  const reactions: MappedItem[] = []
  const learnedReactions = getLearnedReactions(player.reactions)
  for (const reactionVal of learnedReactions) {
    const enumName = Reaction[reactionVal]
    if (!enumName) continue
    const nameKey = enumName.toLowerCase().replace(/_/g, '')
    const match = m.reactions[nameKey]
    if (match) reactions.push(match)
  }
  console.log(`[save-import] Reactions: ${learnedReactions.size} learned, ${reactions.length} mapped`)

  // ── Achievements ──
  // ── Achievements ──
  // player.achievements is an array indexed by achievement ID
  const achievements: MappedAchievement[] = []
  let achievementMissed = 0
  for (let i = 0; i < player.achievements.length; i++) {
    const ach = player.achievements[i]
    if (ach.count === 0) continue

    const match = m.achievements[String(i)]
    if (!match) {
      achievementMissed++
      continue
    }

    const def = getAchievementDefinition(i)
    let tiersCompleted = 0
    const completedTiers: number[] = []
    if (def) {
      tiersCompleted = getCompletedMilestones(ach, def)
      if (def.thresholds.some(t => t === 0)) {
        // Bitfield — check individual bits
        for (let bit = 0; bit < def.milestoneCount; bit++) {
          if ((ach.count >> bit) & 1) completedTiers.push(bit + 1)
        }
      } else {
        // Sequential — first N tiers
        for (let t = 0; t < tiersCompleted; t++) completedTiers.push(t + 1)
      }
    } else {
      // No definition — use read flags
      tiersCompleted = ach.read.filter(Boolean).length
      ach.read.forEach((f, idx) => { if (f) completedTiers.push(idx + 1) })
    }

    achievements.push({
      ...match,
      count: ach.count,
      totalTiers: def?.milestoneCount ?? 1,
      tiersCompleted,
      completedTiers,
    })
  }
  console.log(`[save-import] Achievements: ${achievements.length} mapped, ${achievementMissed} unmapped`)

  return {
    villagers,
    museumDonations,
    recipesKnown,
    catalogItems: uniqueCatalog,
    reactions,
    achievements,
    unmappedMuseum,
    unmappedRecipes,
    unmappedCatalog,
  }
}
