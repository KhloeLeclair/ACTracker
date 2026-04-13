import { type Ref, unref } from 'vue'

const ISLAND_PLACEHOLDER = /\(island\s*name\)/gi

export function useItemName(villageName?: Ref<string | null> | string | null) {
  function formatName(name: string): string {
    const resolved = unref(villageName) ?? 'Island'
    return name.replace(ISLAND_PLACEHOLDER, resolved)
  }

  return { formatName }
}
