import { defineStore } from 'pinia'
import { ref } from 'vue'
import { items as itemsApi, type CategorySummary } from '@/lib/api'
import { readCache, writeCache } from '@/lib/persistent-cache'
import type { GameItem, ItemCategory } from '@shared/types'

// Category summary rarely changes (tied to the items table which only moves on
// deploys). Cache for 24h in localStorage keyed by version 1.
const SUMMARY_CACHE_KEY = 'category-summary'
const SUMMARY_VERSION = 1
const SUMMARY_TTL = 24 * 60 * 60 * 1000

export const useItemStore = defineStore('items', () => {
  const cachedSummary = readCache<CategorySummary[]>(SUMMARY_CACHE_KEY, SUMMARY_VERSION)
  const categorySummary = ref<CategorySummary[]>(cachedSummary ?? [])
  const summaryLoaded = ref(cachedSummary !== null)

  const itemsByCategory = ref<Map<ItemCategory, GameItem[]>>(new Map())
  const itemsById = ref<Map<string, GameItem>>(new Map())

  // Per-category in-flight promises so concurrent callers share a single
  // fetch. Also guards against pagination races where two callers for the
  // same category could otherwise clobber the results.
  const pendingCategory = new Map<ItemCategory, Promise<GameItem[]>>()

  async function fetchCategorySummary(): Promise<CategorySummary[]> {
    if (summaryLoaded.value) return categorySummary.value
    const fresh = await itemsApi.categorySummary()
    categorySummary.value = fresh
    summaryLoaded.value = true
    writeCache(SUMMARY_CACHE_KEY, SUMMARY_VERSION, fresh, SUMMARY_TTL)
    return fresh
  }

  function getCategoryCount(category: ItemCategory): number {
    return categorySummary.value.find(c => c.category === category)?.count ?? 0
  }

  async function fetchCategory(category: ItemCategory): Promise<GameItem[]> {
    const cached = itemsByCategory.value.get(category)
    if (cached) return cached

    const pending = pendingCategory.get(category)
    if (pending) return pending

    const run = (async () => {
      const allItems: GameItem[] = []
      const first = await itemsApi.list(category, { limit: 500 })
      allItems.push(...first.items)

      if (first.total > first.items.length) {
        const pageSize = 500
        const remaining = Math.ceil((first.total - first.items.length) / pageSize)
        const pages = await Promise.all(
          Array.from({ length: remaining }, (_, i) =>
            itemsApi.list(category, { limit: pageSize, offset: first.items.length + i * pageSize })
          )
        )
        for (const page of pages) allItems.push(...page.items)
      }

      itemsByCategory.value.set(category, allItems)
      for (const item of allItems) {
        itemsById.value.set(item.id, item)
      }
      return allItems
    })()

    pendingCategory.set(category, run)
    try {
      return await run
    } finally {
      pendingCategory.delete(category)
    }
  }

  async function fetchItemsByIds(ids: string[]): Promise<GameItem[]> {
    const missing = ids.filter(id => !itemsById.value.has(id))
    if (missing.length > 0) {
      const fetched = await itemsApi.byIds(missing)
      for (const item of fetched) {
        itemsById.value.set(item.id, item)
      }
    }
    return ids.map(id => itemsById.value.get(id)!).filter(Boolean)
  }

  function getItem(id: string): GameItem | undefined {
    return itemsById.value.get(id)
  }

  return {
    categorySummary,
    summaryLoaded,
    itemsByCategory,
    itemsById,
    fetchCategorySummary,
    getCategoryCount,
    fetchCategory,
    fetchItemsByIds,
    getItem,
  }
})
