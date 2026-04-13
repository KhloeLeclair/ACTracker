import type { ItemCategory, CollectionStatus, Season } from './types'

/** Human-readable labels for each category */
export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  villager: 'Villagers',
  bug: 'Bugs',
  fish: 'Fish',
  sea_creature: 'Sea Creatures',
  fossil: 'Fossils',
  art: 'Art',
  song: 'K.K. Songs',
  recipe: 'DIY Recipes',
  gyroid: 'Gyroids',
  reaction: 'Reactions',
  achievement: 'Nook Miles',
  furniture: 'Furniture',
  clothing: 'Clothing',
  wallpaper: 'Wallpaper',
  flooring: 'Flooring',
  rug: 'Rugs',
  tool: 'Tools',
  photo: 'Photos',
  poster: 'Posters',
  flower: 'Flowers',
}

/**
 * Valid statuses for each category, ordered from lowest to highest progression.
 * The last status in the array is the "complete" state.
 */
export const CATEGORY_STATUSES: Record<ItemCategory, CollectionStatus[]> = {
  bug: ['caught', 'donated'],
  fish: ['caught', 'donated'],
  sea_creature: ['caught', 'donated'],
  fossil: ['found', 'donated'],
  art: ['owned', 'donated'],
  villager: ['past', 'current'],
  recipe: ['learned'],
  song: ['owned'],
  gyroid: ['owned'],
  reaction: ['learned'],
  achievement: ['in_progress', 'completed'],
  furniture: ['cataloged', 'owned'],
  clothing: ['cataloged', 'owned'],
  wallpaper: ['cataloged', 'owned'],
  flooring: ['cataloged', 'owned'],
  rug: ['cataloged', 'owned'],
  tool: ['owned'],
  photo: ['owned'],
  poster: ['owned'],
  flower: ['grown'],
}

/** Categories grouped by section for navigation/display */
export const CATEGORY_GROUPS = [
  {
    label: 'Museum',
    categories: ['bug', 'fish', 'sea_creature', 'fossil', 'art'] as ItemCategory[],
  },
  {
    label: 'Collectibles',
    categories: ['song', 'recipe', 'gyroid', 'reaction', 'flower'] as ItemCategory[],
  },
  {
    label: 'Catalog',
    categories: ['furniture', 'clothing', 'wallpaper', 'flooring', 'rug', 'tool', 'photo', 'poster'] as ItemCategory[],
  },
  {
    label: 'Island Life',
    categories: ['villager', 'achievement'] as ItemCategory[],
  },
]

/** Get the current real-world season (used for theme rotation) */
export function getSeason(): Season {
  const month = new Date().getMonth() // 0-11
  if (month >= 2 && month <= 4) return 'spring'
  if (month >= 5 && month <= 7) return 'summer'
  if (month >= 8 && month <= 10) return 'autumn'
  return 'winter'
}

/** Status labels for display */
export const STATUS_LABELS: Record<CollectionStatus, string> = {
  caught: 'Caught',
  donated: 'Donated',
  found: 'Found',
  owned: 'Owned',
  cataloged: 'Cataloged',
  learned: 'Learned',
  grown: 'Grown',
  current: 'Current Resident',
  past: 'Past Resident',
  in_progress: 'In Progress',
  completed: 'Completed',
}
