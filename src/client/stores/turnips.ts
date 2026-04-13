import { defineStore } from 'pinia'
import { ref } from 'vue'
import { turnips as turnipsApi, type TurnipWeek } from '@/lib/api'
import { weekStartISO } from '@shared/turnips/predict'

/** Current-week turnip rows per village, cached across route mounts.
 *
 *  Dashboard and village pages both read this; without a store they each
 *  re-fire N GETs (one per village) every time they mount. Cache keys are
 *  `${villageId}|${weekStartISO}` so a new week naturally invalidates the
 *  previous one. 404s land as `null` so we don't re-request a known-empty row.
 */
export const useTurnipsStore = defineStore('turnips', () => {
  const rows = ref<Map<string, TurnipWeek | null>>(new Map())
  const pending = new Map<string, Promise<TurnipWeek | null>>()

  function key(villageId: string, weekStart: string) {
    return `${villageId}|${weekStart}`
  }

  async function getCurrentWeek(villageId: string): Promise<TurnipWeek | null> {
    const weekStart = weekStartISO(new Date())
    const k = key(villageId, weekStart)

    if (rows.value.has(k)) return rows.value.get(k) ?? null

    const existing = pending.get(k)
    if (existing) return existing

    const run = (async () => {
      try {
        const row = await turnipsApi.get(villageId, weekStart)
        rows.value.set(k, row)
        return row
      } catch {
        // 404 or similar — record the empty result so we don't retry this tick.
        rows.value.set(k, null)
        return null
      } finally {
        pending.delete(k)
      }
    })()

    pending.set(k, run)
    return run
  }

  async function fetchCurrentWeekForVillages(villageIds: string[]): Promise<Map<string, TurnipWeek>> {
    const results = await Promise.all(villageIds.map(async (id) => [id, await getCurrentWeek(id)] as const))
    const next = new Map<string, TurnipWeek>()
    for (const [id, row] of results) {
      if (row && (row.buyPrice != null || (row.sellPrices ?? []).some((s) => s != null))) {
        next.set(id, row)
      }
    }
    return next
  }

  /** Drop a cached row — called after a mutation so the next read refetches. */
  function invalidate(villageId: string, weekStart?: string) {
    if (weekStart) {
      rows.value.delete(key(villageId, weekStart))
      return
    }
    for (const k of [...rows.value.keys()]) {
      if (k.startsWith(`${villageId}|`)) rows.value.delete(k)
    }
  }

  return {
    rows,
    getCurrentWeek,
    fetchCurrentWeekForVillages,
    invalidate,
  }
})
