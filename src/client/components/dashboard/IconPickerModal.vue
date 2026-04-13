<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { search as searchApi } from '@/lib/api'
import type { GameItem, ItemCategory } from '@shared/types'
import { itemImageUrl } from '@shared/item-image'
import { CATEGORY_LABELS } from '@shared/constants'
import { Modal } from '@/components/ui/modal'
import SearchInput from '@/components/ui/SearchInput.vue'

/**
 * Icon picker modal — search the items database and pick an ACNH item as
 * the icon for a custom checklist task. Emits `select` with the chosen
 * item ID and closes.
 *
 * Only categories that have icons and make sense as a task visual are
 * included. Search is debounced so we're not spamming the API on every
 * keystroke.
 */
const props = defineProps<{
  open: boolean
  /** Item ID currently assigned — shown highlighted in results if visible. */
  currentId?: string | null
}>()

const emit = defineEmits<{
  close: []
  select: [itemId: string]
}>()

// Categories the picker searches. Skipping categories that don't have visual
// icons (achievements, reactions) or that aren't useful as task icons (flowers
// without good variety, wallpaper/flooring/rug which are all wall-of-sameness).
const PICKABLE_CATEGORIES: ItemCategory[] = [
  'villager',
  'furniture',
  'tool',
  'clothing',
  'bug',
  'fish',
  'sea_creature',
  'fossil',
  'art',
  'recipe',
  'song',
  'gyroid',
  'photo',
  'poster',
]

const query = ref('')
const selectedCategory = ref<ItemCategory | 'all'>('all')
const results = ref<GameItem[]>([])
const loading = ref(false)
const error = ref<string | null>(null)

// Debounced fetcher — 250ms. Replaces the previous 14-way fan-out with a
// single /search call. In-flight requests are aborted when a new search
// starts so stale results never race into view.
let activeAbort: AbortController | null = null
const doSearch = useDebounceFn(async () => {
  const q = query.value.trim()
  if (q.length < 2) {
    results.value = []
    return
  }
  activeAbort?.abort()
  const controller = new AbortController()
  activeAbort = controller

  loading.value = true
  error.value = null
  try {
    const categories =
      selectedCategory.value === 'all' ? PICKABLE_CATEGORIES : [selectedCategory.value]
    const res = await searchApi.query(q, {
      include: ['items'],
      categories,
      itemLimit: 60,
      signal: controller.signal,
    })
    if (controller.signal.aborted) return
    results.value = res.items ?? []
  } catch (err: any) {
    if (err?.name === 'AbortError') return
    error.value = err.message ?? 'Search failed'
    results.value = []
  } finally {
    if (activeAbort === controller) activeAbort = null
    loading.value = false
  }
}, 250)

watch([query, selectedCategory], () => {
  if (props.open) doSearch()
})

// Reset when the modal opens
watch(() => props.open, (open) => {
  if (open) {
    query.value = ''
    selectedCategory.value = 'all'
    results.value = []
  }
})

function pick(item: GameItem) {
  emit('select', item.id)
  emit('close')
}

const hasResults = computed(() => results.value.length > 0)
</script>

<template>
  <Modal :open="open" @close="emit('close')">
    <div class="icon-picker">
      <h2 class="modal-title">Choose an icon</h2>
      <p class="hint">Search our item database and pick something that fits.</p>

      <!-- Search + category filter -->
      <div class="picker-search-row">
        <SearchInput v-model="query" placeholder="Search items…" :autofocus="true" />
        <select v-model="selectedCategory" class="picker-category-select">
          <option value="all">All categories</option>
          <option v-for="cat in PICKABLE_CATEGORIES" :key="cat" :value="cat">
            {{ CATEGORY_LABELS[cat] }}
          </option>
        </select>
      </div>

      <!-- Results -->
      <div class="picker-results" :class="{ loading }">
        <p v-if="error" class="picker-error">{{ error }}</p>
        <p v-else-if="query.trim().length < 2" class="picker-prompt">Type at least 2 characters to search.</p>
        <p v-else-if="loading && !hasResults" class="picker-prompt">Searching…</p>
        <p v-else-if="!hasResults" class="picker-prompt">No items matching "{{ query }}".</p>
        <div v-else class="picker-grid">
          <button
            v-for="item in results"
            :key="item.id"
            type="button"
            class="picker-cell"
            :class="{ selected: item.id === currentId }"
            :title="item.name"
            @click="pick(item)"
          >
            <img v-if="itemImageUrl(item)" :src="itemImageUrl(item)!" :alt="item.name" loading="lazy" />
            <span class="picker-cell-name">{{ item.name }}</span>
          </button>
        </div>
      </div>
    </div>
  </Modal>
</template>

<style scoped>
.icon-picker {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.icon-picker h2 {
  /* Override .modal-title's mb-6 because the picker uses gap on the parent */
  margin: 0;
}

.hint {
  font-size: var(--text-sm);
  color: var(--accent-text-muted);
  margin: 0;
}

.picker-search-row {
  display: flex;
  gap: var(--space-3);
}

.picker-category-select {
  padding: var(--space-1) var(--space-3);
  border: 1.5px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  border-radius: var(--radius-md);
  background: var(--accent-bg);
  color: var(--accent-text);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  outline: none;
  cursor: pointer;
}

.picker-results {
  min-height: 12rem;
  max-height: 22rem;
  overflow-y: auto;
  padding: var(--space-1);
}

.picker-results.loading {
  opacity: 0.6;
}

.picker-prompt,
.picker-error {
  text-align: center;
  padding: var(--space-9) var(--space-6);
  color: var(--accent-text-muted);
  font-size: var(--text-base);
  font-weight: var(--weight-normal);
  margin: 0;
}

.picker-error {
  color: var(--color-rose-500);
}

.picker-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(5rem, 1fr));
  gap: var(--space-2);
}

.picker-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-2) var(--space-1);
  background: color-mix(in srgb, var(--accent-text-muted) 6%, transparent);
  border: 1.5px solid transparent;
  border-radius: var(--radius-md);
  cursor: pointer;
  font-family: var(--font-sans);
  transition: transform 0.1s, border-color 0.15s, background 0.15s;
}

.picker-cell:hover {
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
  border-color: color-mix(in srgb, var(--accent-primary) 35%, transparent);
  transform: translateY(-1px);
}

.picker-cell.selected {
  border-color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
}

.picker-cell img {
  width: 2.5rem;
  height: 2.5rem;
  object-fit: contain;
}

.picker-cell-name {
  font-size: var(--text-2xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  text-align: center;
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  max-width: 100%;
}
</style>
