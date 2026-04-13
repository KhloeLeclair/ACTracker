<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { search as searchApi, type SearchResponse } from '@/lib/api'
import { useItemDetailStore } from '@/stores/itemDetail'
import { useItemName } from '@/composables/useItemName'
import { usePageTitle } from '@/composables/usePageTitle'
import { itemImageUrl } from '@shared/item-image'
import { CATEGORY_LABELS } from '@shared/constants'
import type { GameItem, ItemCategory } from '@shared/types'
import SearchInput from '@/components/ui/SearchInput.vue'

/**
 * Full search results page. Hydrates `q` from the URL so results are
 * shareable/back-navigable, queries the unified /search endpoint with higher
 * limits, and renders each section as its own scrollable block. Clicking an
 * item opens the global detail modal; villages and friends navigate as usual.
 */

const route = useRoute()
const router = useRouter()
const itemDetail = useItemDetailStore()
const { formatName } = useItemName(ref(null))

const query = ref(String(route.query.q ?? ''))
const inputQuery = ref(query.value)
const results = ref<SearchResponse>({})
const loading = ref(false)
const error = ref<string | null>(null)

usePageTitle(() => (query.value ? `Search: ${query.value}` : 'Search'))

let activeAbort: AbortController | null = null

async function runSearch() {
  const q = query.value.trim()
  if (q.length < 2) {
    results.value = {}
    loading.value = false
    return
  }
  activeAbort?.abort()
  const controller = new AbortController()
  activeAbort = controller
  loading.value = true
  error.value = null
  try {
    const res = await searchApi.query(q, {
      include: ['items', 'villages', 'friends'],
      itemLimit: 60,
      villageLimit: 30,
      friendLimit: 30,
      signal: controller.signal,
    })
    if (controller.signal.aborted) return
    results.value = res
  } catch (err: any) {
    if (err?.name === 'AbortError') return
    error.value = err.message ?? 'Search failed'
    results.value = {}
  } finally {
    if (activeAbort === controller) activeAbort = null
    loading.value = false
  }
}

// Re-run whenever the URL query changes (back/forward, external nav).
watch(
  () => route.query.q,
  (next) => {
    const q = String(next ?? '')
    query.value = q
    inputQuery.value = q
    runSearch()
  },
  { immediate: true },
)

function submitQuery() {
  const q = inputQuery.value.trim()
  if (q.length < 2) return
  router.replace({ name: 'search', query: { q } })
}

// If the user clears the input via SearchInput's X button, reset the URL too
// so back-navigation behaves consistently. Plain typing doesn't trip this —
// only the transition from "had a value" → "empty".
watch(inputQuery, (next, prev) => {
  if (prev && !next) {
    router.replace({ name: 'search', query: {} })
    results.value = {}
  }
})

function openItem(item: GameItem) {
  itemDetail.open(item)
}

function goVillage(villageId: string) {
  router.push(`/v/${villageId}`)
}

function goFriend(slug: string | null, id: string) {
  if (slug) router.push(`/u/${slug}`)
  else router.push(`/friends?focus=${id}`)
}

const hasAny = computed(() =>
  (results.value.items?.length ?? 0) +
    (results.value.villages?.length ?? 0) +
    (results.value.friends?.length ?? 0) >
  0,
)
</script>

<template>
  <div class="search-page">
    <h1>Search</h1>

    <form class="search-form" @submit.prevent="submitQuery">
      <SearchInput
        v-model="inputQuery"
        placeholder="Search items, villages, friends…"
        :autofocus="true"
        class="search-input-large"
      />
    </form>

    <p v-if="query.trim().length < 2" class="placeholder">
      Type at least 2 characters and press Enter.
    </p>
    <p v-else-if="loading && !hasAny" class="placeholder">Searching…</p>
    <p v-else-if="error" class="placeholder error">{{ error }}</p>
    <p v-else-if="!hasAny" class="placeholder">No results for "{{ query }}".</p>

    <template v-else>
      <section v-if="results.items?.length" class="result-section">
        <h2>Items <span class="count">({{ results.items.length }})</span></h2>
        <div class="item-grid">
          <button
            v-for="item in results.items"
            :key="item.id"
            type="button"
            class="item-card"
            @click="openItem(item)"
          >
            <img
              v-if="itemImageUrl(item)"
              :src="itemImageUrl(item)!"
              :alt="item.name"
              class="item-card-icon"
              loading="lazy"
            />
            <div class="item-card-text">
              <span class="item-card-name">{{ formatName(item.name) }}</span>
              <span class="item-card-cat">{{ CATEGORY_LABELS[item.category as ItemCategory] ?? item.category }}</span>
            </div>
          </button>
        </div>
      </section>

      <section v-if="results.villages?.length" class="result-section">
        <h2>Villages <span class="count">({{ results.villages.length }})</span></h2>
        <div class="row-list">
          <button
            v-for="v in results.villages"
            :key="v.id"
            type="button"
            class="row-card"
            @click="goVillage(v.id)"
          >
            <img v-if="v.ownerImage" :src="v.ownerImage" :alt="v.ownerName" class="row-avatar" />
            <div class="row-text">
              <span class="row-name">{{ v.name }}</span>
              <span class="row-meta">{{ v.owned ? 'Your village' : v.ownerName }}</span>
            </div>
          </button>
        </div>
      </section>

      <section v-if="results.friends?.length" class="result-section">
        <h2>Friends <span class="count">({{ results.friends.length }})</span></h2>
        <div class="row-list">
          <button
            v-for="f in results.friends"
            :key="f.id"
            type="button"
            class="row-card"
            @click="goFriend(f.shareSlug, f.id)"
          >
            <img v-if="f.image" :src="f.image" :alt="f.name" class="row-avatar" />
            <div class="row-text">
              <span class="row-name">{{ f.name }}</span>
              <span class="row-meta">Friend</span>
            </div>
          </button>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.search-page h1 {
  font-size: 2rem;
  font-weight: 900;
  margin: 0 0 1rem;
}

.search-form {
  margin-bottom: 1.5rem;
}

/* Larger variant for the dedicated search page — SearchInput's defaults are
   tuned for in-page filter bars; here we want the input to feel like a
   headline control. */
.search-input-large {
  max-width: 36rem;
}

.search-input-large :deep(.search-input-field) {
  font-size: 1rem;
  padding: 0.65rem 0;
}

/* Search page uses a slightly less tall placeholder than the default. */
.placeholder {
  padding: 3rem 2rem;
}

.placeholder.error {
  color: var(--color-rose-500);
}

.result-section {
  margin-bottom: 2rem;
}

.result-section h2 {
  font-size: 1rem;
  font-weight: 800;
  margin: 0 0 0.75rem;
}

.count {
  color: var(--accent-text-muted);
  font-weight: 600;
  font-size: 0.85rem;
}

.item-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
  gap: 0.5rem;
}

.item-card {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.6rem 0.75rem;
  background: var(--accent-surface);
  border: none;
  border-radius: 0.6rem 0.8rem 0.7rem 0.9rem / 0.8rem 0.6rem 0.9rem 0.7rem;
  cursor: pointer;
  text-align: left;
  font-family: var(--font-sans);
  transition: background 0.15s, transform 0.1s;
}

.item-card:hover {
  background: color-mix(in srgb, var(--accent-primary) 8%, var(--accent-surface));
  transform: translateY(-1px);
}

.item-card-icon {
  width: 2.5rem;
  height: 2.5rem;
  object-fit: contain;
  flex-shrink: 0;
}

.item-card-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.item-card-name {
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--accent-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-card-cat {
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--accent-text-muted);
}

.row-list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.row-card {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.6rem 0.85rem;
  background: var(--accent-surface);
  border: none;
  border-radius: 0.7rem 0.9rem 0.8rem 1rem / 0.9rem 0.7rem 1rem 0.8rem;
  cursor: pointer;
  text-align: left;
  font-family: var(--font-sans);
  transition: background 0.15s;
}

.row-card:hover {
  background: color-mix(in srgb, var(--accent-primary) 8%, var(--accent-surface));
}

.row-avatar {
  width: 2.25rem;
  height: 2.25rem;
  border-radius: var(--radius-full);
  object-fit: cover;
  flex-shrink: 0;
}

.row-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.row-name {
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--accent-text);
}

.row-meta {
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--accent-text-muted);
}
</style>
