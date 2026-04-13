import { defineStore } from 'pinia'
import { ref } from 'vue'
import { collections as collectionsApi } from '@/lib/api'
import { useVillageStore } from './village'
import type { Village } from '@shared/types'

/**
 * Caches village info by ID. Checks the user's own village store first,
 * then fetches from the public API and caches the result.
 * Any component that needs a village name can call `resolve(id)`.
 */
export const useVillageCacheStore = defineStore('villageCache', () => {
  const cache = ref<Map<string, Village>>(new Map())
  const pending = new Map<string, Promise<Village | null>>()

  function getVillage(villageId: string): Village | null {
    // Check own villages first
    const villageStore = useVillageStore()
    const own = villageStore.villages.find(v => v.id === villageId)
    if (own) return own

    // Check cache
    const cached = cache.value.get(villageId)
    if (cached) return cached

    // Not available yet — trigger a fetch (non-blocking)
    if (!pending.has(villageId)) {
      resolve(villageId)
    }

    return null
  }

  function getName(villageId: string): string | null {
    return getVillage(villageId)?.name ?? null
  }

  async function resolve(villageId: string): Promise<Village | null> {
    // Check own villages first
    const villageStore = useVillageStore()
    const own = villageStore.villages.find(v => v.id === villageId)
    if (own) return own

    // Check cache
    if (cache.value.has(villageId)) return cache.value.get(villageId)!

    // Check if already fetching
    if (pending.has(villageId)) return pending.get(villageId)!

    // Fetch from API
    const promise = collectionsApi.villageInfo(villageId)
      .then(village => {
        cache.value = new Map(cache.value).set(villageId, village)
        pending.delete(villageId)
        return village
      })
      .catch(() => {
        pending.delete(villageId)
        return null
      })

    pending.set(villageId, promise)
    return promise
  }

  return { cache, getVillage, getName, resolve }
})
