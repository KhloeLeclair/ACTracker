import { defineStore } from 'pinia'
import { ref } from 'vue'
import { checklistApi, type ChecklistItem, type ChecklistResponse } from '@/lib/api'

/** Multi-village checklist store. Holds checklists + today's completion set
 *  per village. Updated by local API writes and by live events from other
 *  tabs/devices. */
export const useChecklistStore = defineStore('checklist', () => {
  const byVillage = ref<Map<string, ChecklistResponse>>(new Map())
  const loadedVillages = ref<Set<string>>(new Set())
  const loadingVillages = ref<Set<string>>(new Set())

  function getData(villageId: string): ChecklistResponse | null {
    return byVillage.value.get(villageId) ?? null
  }

  function isLoaded(villageId: string): boolean {
    return loadedVillages.value.has(villageId)
  }

  async function fetch(villageId: string, force = false): Promise<ChecklistResponse | null> {
    if (!force && loadedVillages.value.has(villageId)) return byVillage.value.get(villageId) ?? null
    if (loadingVillages.value.has(villageId)) return byVillage.value.get(villageId) ?? null
    loadingVillages.value.add(villageId)
    try {
      const data = await checklistApi.get(villageId)
      byVillage.value.set(villageId, data)
      byVillage.value = new Map(byVillage.value)
      loadedVillages.value.add(villageId)
      return data
    } finally {
      loadingVillages.value.delete(villageId)
    }
  }

  /** Apply a toggle event: flip completion for the given checklist/subItem. */
  function applyToggle(villageId: string, checklistId: string, subItemId: string | null, completed: boolean) {
    const data = byVillage.value.get(villageId)
    if (!data) return
    const key = `${checklistId}:${subItemId ?? ''}`
    const completedKeys = new Set(data.completedKeys)
    if (completed) {
      completedKeys.add(key)
    } else {
      completedKeys.delete(key)
    }
    byVillage.value.set(villageId, {
      ...data,
      completedKeys: [...completedKeys],
      completions: completedKeys.size,
    })
    byVillage.value = new Map(byVillage.value)
  }

  /** Apply an add event: insert a new checklist item. */
  function applyAdd(villageId: string, checklist: ChecklistItem) {
    const data = byVillage.value.get(villageId)
    if (!data) return
    if (data.checklists.some(c => c.id === checklist.id)) return
    byVillage.value.set(villageId, {
      ...data,
      checklists: [...data.checklists, checklist],
    })
    byVillage.value = new Map(byVillage.value)
  }

  /** Apply an update event: merge changes into the checklist row. */
  function applyUpdate(villageId: string, checklistId: string, changes: Partial<ChecklistItem>) {
    const data = byVillage.value.get(villageId)
    if (!data) return
    const idx = data.checklists.findIndex(c => c.id === checklistId)
    if (idx === -1) return
    const next = [...data.checklists]
    next[idx] = { ...next[idx], ...changes }
    byVillage.value.set(villageId, { ...data, checklists: next })
    byVillage.value = new Map(byVillage.value)
  }

  /** Apply a delete event: drop the checklist and any completions referencing it. */
  function applyDelete(villageId: string, checklistId: string) {
    const data = byVillage.value.get(villageId)
    if (!data) return
    const filtered = data.checklists.filter(c => c.id !== checklistId)
    const completedKeys = data.completedKeys.filter(k => !k.startsWith(checklistId + ':'))
    byVillage.value.set(villageId, {
      ...data,
      checklists: filtered,
      completedKeys,
      completions: completedKeys.length,
    })
    byVillage.value = new Map(byVillage.value)
  }

  function dropVillage(villageId: string) {
    byVillage.value.delete(villageId)
    byVillage.value = new Map(byVillage.value)
    loadedVillages.value.delete(villageId)
  }

  function clear() {
    byVillage.value = new Map()
    loadedVillages.value = new Set()
    loadingVillages.value = new Set()
  }

  return {
    byVillage,
    loadedVillages,
    getData,
    isLoaded,
    fetch,
    applyToggle,
    applyAdd,
    applyUpdate,
    applyDelete,
    dropVillage,
    clear,
  }
})
