import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { collections as collectionsApi } from '@/lib/api'
import { invalidateItemStatus } from '@/components/collection/itemStatusCache'
import type { CollectionEntry, ItemCategory } from '@shared/types'

/** Multi-village collection store. Holds per-village collection entries keyed
 *  by villageId. Data fetches on demand and survives route changes so pages
 *  like the Dashboard and Villages list can share state with the Collection
 *  view, and so incoming live-update messages can mutate the right slot. */
export const useCollectionStore = defineStore('collection', () => {
  const entriesByVillage = ref<Map<string, CollectionEntry[]>>(new Map())
  const loadedVillages = ref<Set<string>>(new Set())
  const loadingVillages = ref<Set<string>>(new Set())

  /** Derived map: villageId -> category -> Set<itemId> of *collected* items.
   *  Excludes wishlist-only entries and in_progress achievements. Rebuilt
   *  whenever any entry changes. Cheap: O(total entries across all villages). */
  const collectedByVillage = computed(() => {
    const result = new Map<string, Map<string, Set<string>>>()
    for (const [villageId, entries] of entriesByVillage.value) {
      const byCategory = new Map<string, Set<string>>()
      for (const entry of entries) {
        if (!entry.status) continue
        if (entry.category === 'achievement' && entry.status === 'in_progress') continue
        if (!byCategory.has(entry.category)) byCategory.set(entry.category, new Set())
        byCategory.get(entry.category)!.add(entry.itemId)
      }
      result.set(villageId, byCategory)
    }
    return result
  })

  // ── Queries ──

  function getEntries(villageId: string): CollectionEntry[] {
    return entriesByVillage.value.get(villageId) ?? []
  }

  function getEntry(villageId: string, category: ItemCategory, itemId: string): CollectionEntry | undefined {
    return getEntries(villageId).find(e => e.category === category && e.itemId === itemId)
  }

  function isCollected(villageId: string, category: ItemCategory, itemId: string): boolean {
    return collectedByVillage.value.get(villageId)?.get(category)?.has(itemId) ?? false
  }

  function collectedSet(villageId: string, category: ItemCategory): Set<string> {
    return collectedByVillage.value.get(villageId)?.get(category) ?? new Set()
  }

  function collectedCount(villageId: string, category: ItemCategory): number {
    return collectedSet(villageId, category).size
  }

  function collectedByCategory(villageId: string): Map<string, Set<string>> {
    return collectedByVillage.value.get(villageId) ?? new Map()
  }

  function isLoaded(villageId: string): boolean {
    return loadedVillages.value.has(villageId)
  }

  function isLoading(villageId: string): boolean {
    return loadingVillages.value.has(villageId)
  }

  // ── Fetching ──

  /** Fetch entries for a single village. No-op if already loaded unless forced.
   *  Vue 3 tracks Map.set natively, so we don't need to reassign the ref. */
  async function fetchForVillage(villageId: string, force = false): Promise<void> {
    if (!force && loadedVillages.value.has(villageId)) return
    if (loadingVillages.value.has(villageId)) return
    loadingVillages.value.add(villageId)
    try {
      const villageEntries = await collectionsApi.list(villageId)
      entriesByVillage.value.set(villageId, villageEntries)
      loadedVillages.value.add(villageId)
    } finally {
      loadingVillages.value.delete(villageId)
    }
  }

  /** Fetch entries for multiple villages in parallel. Skips already-loaded ones. */
  async function fetchForVillages(villageIds: string[]): Promise<void> {
    await Promise.all(villageIds.map(id => fetchForVillage(id)))
  }

  /** Force refetch. Used after bulk imports or live bulk_update messages. */
  async function refetchVillage(villageId: string): Promise<void> {
    await fetchForVillage(villageId, true)
  }

  // ── Mutations (used by local API writes and incoming live updates) ──

  /** Upsert a single entry. Creates a village slot if the village isn't
   *  loaded yet — this is safe because the next fetch replaces the whole list. */
  function upsertEntry(entry: CollectionEntry) {
    const list = entriesByVillage.value.get(entry.villageId) ?? []
    const idx = list.findIndex(e => e.category === entry.category && e.itemId === entry.itemId)
    const next = [...list]
    if (idx !== -1) {
      next[idx] = entry
    } else {
      next.push(entry)
    }
    entriesByVillage.value.set(entry.villageId, next)
    invalidateItemStatus(entry.category as ItemCategory, entry.itemId)
  }

  /** Remove an entry. No-op if the village isn't loaded or the entry doesn't exist. */
  function removeEntry(villageId: string, category: ItemCategory, itemId: string) {
    const list = entriesByVillage.value.get(villageId)
    if (!list) return
    const next = list.filter(e => !(e.category === category && e.itemId === itemId))
    if (next.length === list.length) return
    entriesByVillage.value.set(villageId, next)
    invalidateItemStatus(category, itemId)
  }

  /** Drop all cached data for a village (e.g. on village_delete live event). */
  function dropVillage(villageId: string) {
    entriesByVillage.value.delete(villageId)
    loadedVillages.value.delete(villageId)
  }

  /** Clear everything (e.g. on sign out). */
  function clear() {
    entriesByVillage.value = new Map()
    loadedVillages.value = new Set()
    loadingVillages.value = new Set()
  }

  return {
    entriesByVillage,
    loadedVillages,
    loadingVillages,
    collectedByVillage,
    getEntries,
    getEntry,
    isCollected,
    collectedSet,
    collectedCount,
    collectedByCategory,
    isLoaded,
    isLoading,
    fetchForVillage,
    fetchForVillages,
    refetchVillage,
    upsertEntry,
    removeEntry,
    dropVillage,
    clear,
  }
})
