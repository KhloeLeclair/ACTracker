import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { GameItem } from '@shared/types'

/** Global item detail modal state.
 *
 *  Any component (header search, dashboard card, page) can call `open(item)`
 *  to surface the shared ItemDetailModal / AchievementDetailModal mounted in
 *  App.vue. Keeps detail UI decoupled from the page it was triggered from —
 *  the header search, for instance, doesn't need to know which village the
 *  user is currently viewing. */
export const useItemDetailStore = defineStore('itemDetail', () => {
  const item = ref<GameItem | null>(null)
  const isOpen = ref(false)
  /** Optional village context — the detail modal highlights this village in
   *  the per-village breakdown. Left null for header-triggered opens. */
  const contextVillageId = ref<string | null>(null)

  const isAchievement = computed(() => item.value?.category === 'achievement')

  function open(next: GameItem, options?: { contextVillageId?: string | null }) {
    item.value = next
    contextVillageId.value = options?.contextVillageId ?? null
    isOpen.value = true
  }

  function close() {
    isOpen.value = false
  }

  return { item, isOpen, contextVillageId, isAchievement, open, close }
})
