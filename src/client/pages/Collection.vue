<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { useVillageStore } from '@/stores/village'
import { useCollectionStore } from '@/stores/collection'
import { useVillageCacheStore } from '@/stores/villageCache'
import { useItemStore } from '@/stores/items'
import { collections as collectionsApi } from '@/lib/api'
import { CATEGORY_LABELS, CATEGORY_STATUSES, STATUS_LABELS } from '@shared/constants'
import type { GameItem, ItemCategory, CollectionStatus } from '@shared/types'
import { itemImageUrl } from '@shared/item-image'
import StatusCheckbox from '@/components/collection/StatusCheckbox.vue'
import ItemDetailModal from '@/components/collection/ItemDetailModal.vue'
import AchievementDetailModal from '@/components/collection/AchievementDetailModal.vue'
import VirtualGrid from '@/components/ui/VirtualGrid.vue'
import VirtualList from '@/components/ui/VirtualList.vue'
import AchievementTierDots from '@/components/collection/AchievementTierDots.vue'
import PatternFlag from '@/components/ui/PatternFlag.vue'
import SearchInput from '@/components/ui/SearchInput.vue'
import { useItemName } from '@/composables/useItemName'
import { usePageTitle } from '@/composables/usePageTitle'
import { LayoutGrid, List, Eye, EyeOff, ArrowUpAZ, Hash, Heart } from 'lucide-vue-next'

const route = useRoute()
const router = useRouter()
const villageStore = useVillageStore()
const collectionStore = useCollectionStore()
const itemStore = useItemStore()

// Resolve village ID from URL — '_active'/'_first' means use the first village
const urlVillageId = computed(() => route.params.villageId as string)
const villageId = computed(() => {
  if (urlVillageId.value === '_active' || urlVillageId.value === '_first') {
    return villageStore.villages[0]?.id ?? null
  }
  return urlVillageId.value
})
const isOwner = computed(() => {
  if (!villageId.value) return false
  return villageStore.villages.some(v => v.id === villageId.value)
})

// Village info via cache (name + flag pattern)
const villageCache = useVillageCacheStore()
const cachedVillage = computed(() => {
  if (!villageId.value) return null
  return villageCache.getVillage(villageId.value)
})
const villageName = computed(() => cachedVillage.value?.name ?? null)
const villageFlagPattern = computed(() => cachedVillage.value?.flagPattern ?? null)
const { formatName } = useItemName(villageName)

const category = computed(() => route.params.category as ItemCategory)
const label = computed(() => CATEGORY_LABELS[category.value] ?? category.value)

usePageTitle(() => villageName.value ? `${villageName.value}'s ${label.value}` : label.value)
const statuses = computed(() => CATEGORY_STATUSES[category.value] ?? [])
const isCritter = computed(() => ['bug', 'fish', 'sea_creature'].includes(category.value))

// Items list
const allItems = ref<GameItem[]>([])
const loading = ref(false)
const totalItems = ref(0)

// UI state — view prefs persist, transient filters don't
const searchQuery = ref('')
const viewMode = useLocalStorage<'grid' | 'table'>('actracker-collection-view', 'grid')
const hideCompleted = useLocalStorage<boolean>('actracker-collection-hide-completed', false)
const sortMode = useLocalStorage<'alpha' | 'game'>('actracker-collection-sort', 'alpha')
const statusFilter = ref<CollectionStatus | 'wishlisted' | ''>('')

// Detail modal
const selectedItem = ref<GameItem | null>(null)
const modalOpen = ref(false)

function openDetail(item: GameItem) {
  selectedItem.value = item
  modalOpen.value = true
}

// Delegate to the items store so pagination, caching, and in-flight dedupe
// are shared across pages (Collection, VillageProfile, icon picker, etc.).
async function fetchItems() {
  loading.value = true
  try {
    const cat = category.value
    const list = await itemStore.fetchCategory(cat)
    // Guard against stale navigation — if the user switched categories while
    // we were fetching, discard.
    if (cat !== category.value) return
    allItems.value = list
    totalItems.value = list.length
  } finally {
    loading.value = false
  }
}

// Village validity
const notFound = ref(false)
const accessDenied = ref(false)

// Fetch collection for the village in the URL
async function fetchCollection() {
  if (!villageId.value) return
  try {
    await collectionStore.fetchForVillage(villageId.value)
    notFound.value = false
    accessDenied.value = false
  } catch (err: any) {
    if (err.status === 404) {
      notFound.value = true
    } else if (err.status === 403) {
      accessDenied.value = true
    }
  }
}

// Village-scoped wrappers for the multi-village store — kept so template
// expressions stay short.
function storeIsCollected(cat: ItemCategory, id: string): boolean {
  return villageId.value ? collectionStore.isCollected(villageId.value, cat, id) : false
}
function storeGetEntry(cat: ItemCategory, id: string) {
  return villageId.value ? collectionStore.getEntry(villageId.value, cat, id) : undefined
}
const storeLoaded = computed(() => villageId.value ? collectionStore.isLoaded(villageId.value) : false)

async function validateAndFetchVillage() {
  if (!villageId.value) return
  try {
    await villageCache.resolve(villageId.value)
    notFound.value = false
  } catch {
    notFound.value = true
  }
}

// Single watcher for both route params — prevents double-fetching when
// category and villageId change in the same tick. Items only depend on
// category; collection/village validation depend on both, so run them once.
let lastCategory: ItemCategory | null = null
watch([category, villageId], () => {
  if (category.value !== lastCategory) {
    lastCategory = category.value
    fetchItems()
  }
  fetchCollection()
  validateAndFetchVillage()
}, { immediate: true })

// Filtered + sorted items
const displayItems = computed(() => {
  let items = [...allItems.value]

  // Search filter
  if (searchQuery.value) {
    const q = searchQuery.value.toLowerCase()
    items = items.filter(item => item.name.toLowerCase().includes(q))
  }

  // Status filter
  if (statusFilter.value) {
    items = items.filter(item => {
      const entry = storeGetEntry(category.value, item.id)
      if (statusFilter.value === 'wishlisted') return entry?.wishlisted === true
      return entry?.status === statusFilter.value
    })
  }

  // Hide completed
  if (hideCompleted.value) {
    const maxStatus = statuses.value[statuses.value.length - 1]
    items = items.filter(item => {
      const entry = storeGetEntry(category.value, item.id)
      return entry?.status !== maxStatus
    })
  }

  // Sort
  if (sortMode.value === 'alpha') {
    items.sort((a, b) => a.name.localeCompare(b.name))
  } else {
    // Game order — use the number field from data
    items.sort((a, b) => {
      const numA = (a.data as any)?.number ?? 9999
      const numB = (b.data as any)?.number ?? 9999
      return numA - numB
    })
  }

  return items
})

const collectedCount = computed(() => villageId.value ? collectionStore.collectedCount(villageId.value, category.value) : 0)
const currentMonth = new Date().getMonth() + 1

function isAvailableNow(item: GameItem): boolean {
  if (!isCritter.value) return false
  const data = item.data as Record<string, unknown> | null
  const key = (villageStore.activeVillage?.hemisphere ?? 'north') === 'north' ? 'north_months' : 'south_months'
  const months = data?.[key] as number[] | undefined
  return months?.includes(currentMonth) ?? false
}

// Status cycling — only works if the user owns this village
async function cycleStatus(item: GameItem) {
  if (!isOwner.value || !villageId.value) return

  const validStatuses = statuses.value
  if (validStatuses.length === 0) return

  const entry = storeGetEntry(category.value, item.id)
  const currentIdx = entry ? validStatuses.indexOf(entry.status as CollectionStatus) : -1
  const nextIdx = currentIdx + 1

  if (nextIdx >= validStatuses.length) {
    await collectionsApi.remove(villageId.value, category.value, item.id)
    collectionStore.removeEntry(villageId.value, category.value, item.id)
    return
  }

  const newEntry = await collectionsApi.set(villageId.value, {
    category: category.value,
    itemId: item.id,
    status: validStatuses[nextIdx],
  })
  collectionStore.upsertEntry(newEntry)
}

function getStatusLabel(item: GameItem): string | null {
  const entry = storeGetEntry(category.value, item.id)
  if (!entry || !entry.status) return null
  return STATUS_LABELS[entry.status as CollectionStatus] ?? entry.status
}

function isWishlisted(item: GameItem): boolean {
  const entry = storeGetEntry(category.value, item.id)
  return entry?.wishlisted ?? false
}

const isAchievementCategory = computed(() => category.value === 'achievement')

function getAchievementTier(item: GameItem): number {
  const entry = storeGetEntry('achievement', item.id)
  if (!entry?.metadata) return 0
  return (entry.metadata as any).tier ?? 0
}

function getAchievementNumTiers(item: GameItem): number {
  return (item.data as any)?.num_tiers ?? 0
}

function getAchievementCompletedTiers(item: GameItem): number[] | undefined {
  const entry = storeGetEntry('achievement', item.id)
  if (!entry?.metadata) return undefined
  const ct = (entry.metadata as any).completedTiers
  return Array.isArray(ct) ? ct : undefined
}
</script>

<template>
  <div class="collection">
    <!-- 404 -->
    <div v-if="notFound" class="placeholder">
      <h2>Village not found</h2>
      <p>This village doesn't exist or may have been deleted.</p>
      <RouterLink to="/dashboard" class="btn-back">Back to Dashboard</RouterLink>
    </div>

    <!-- 403 -->
    <div v-else-if="accessDenied" class="placeholder">
      <h2>Collection is private</h2>
      <p>This user's collection is not publicly visible.</p>
      <RouterLink to="/dashboard" class="btn-back">Back to Dashboard</RouterLink>
    </div>

    <template v-else-if="!notFound && !accessDenied">
    <div class="collection-header">
      <RouterLink
        v-if="villageFlagPattern && villageId"
        :to="`/v/${villageId}`"
        class="collection-header-flag"
        :title="villageName ?? ''"
      >
        <PatternFlag :pattern="villageFlagPattern" :size="4" />
      </RouterLink>
      <div>
        <h1 class="page-title">
          <RouterLink v-if="villageName" :to="`/v/${villageId}`" class="village-name-link">{{ villageName }}'s</RouterLink>
          {{ label }}
        </h1>
        <p class="subtitle" v-if="storeLoaded">
          {{ collectedCount }} / {{ totalItems }} collected
        </p>
      </div>
    </div>

    <!-- Controls -->
    <div class="collection-controls">
      <SearchInput v-model="searchQuery" />

      <div class="control-buttons">
        <!-- Status filter -->
        <select v-model="statusFilter" class="control-select">
          <option value="">All statuses</option>
          <option v-for="s in statuses" :key="s" :value="s">{{ STATUS_LABELS[s] }}</option>
          <option value="wishlisted">Wishlisted</option>
        </select>

        <!-- Hide completed -->
        <button
          class="control-btn"
          :class="{ active: hideCompleted }"
          :title="hideCompleted ? 'Show completed' : 'Hide completed'"
          @click="hideCompleted = !hideCompleted"
        >
          <EyeOff v-if="hideCompleted" :size="16" />
          <Eye v-else :size="16" />
        </button>

        <!-- Sort mode -->
        <button
          class="control-btn"
          :title="sortMode === 'alpha' ? 'Alphabetical order' : 'Game order'"
          @click="sortMode = sortMode === 'alpha' ? 'game' : 'alpha'"
        >
          <ArrowUpAZ v-if="sortMode === 'alpha'" :size="16" />
          <Hash v-else :size="16" />
        </button>

        <!-- View mode -->
        <button
          class="control-btn"
          :title="viewMode === 'grid' ? 'Card view' : 'Table view'"
          @click="viewMode = viewMode === 'grid' ? 'table' : 'grid'"
        >
          <LayoutGrid v-if="viewMode === 'grid'" :size="16" />
          <List v-else :size="16" />
        </button>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="placeholder">Loading...</div>

    <!-- Empty results -->
    <div v-else-if="displayItems.length === 0" class="placeholder">
      <template v-if="searchQuery">No items matching "{{ searchQuery }}"</template>
      <template v-else-if="hideCompleted">All items completed!</template>
      <template v-else>No items in this category yet.</template>
    </div>

    <!-- Grid view (virtualized) -->
    <VirtualGrid
      v-else-if="viewMode === 'grid'"
      :items="displayItems"
      :item-height="isAchievementCategory ? 130 : 150"
      :min-item-width="isAchievementCategory ? 250 : 150"
      :max-columns="isAchievementCategory ? 3 : 5"
      :buffer="5"
      class="virtual-grid-wrapper"
    >
      <template #default="{ item }: { item: GameItem }">
        <!-- Achievement card -->
        <div
          v-if="isAchievementCategory"
          class="achievement-card card-hover"
          :class="{ completed: storeIsCollected(category, item.id) }"
          @click="openDetail(item)"
        >
          <div class="ach-card-header">
            <span class="ach-card-name">{{ formatName(item.name) }}</span>
            <span class="ach-card-progress" :class="{ missing: getAchievementTier(item) === 0 }">
              {{ getAchievementTier(item) > 0 ? `${getAchievementTier(item)} / ${getAchievementNumTiers(item)}` : 'Not started' }}
            </span>
          </div>
          <div class="ach-card-stamps">
            <AchievementTierDots
              :num-tiers="getAchievementNumTiers(item)"
              :current-tier="getAchievementTier(item)"
              :completed-tiers="getAchievementCompletedTiers(item)"
              :large="true"
            />
          </div>
          <Heart v-if="isWishlisted(item)" :size="14" class="wishlist-heart" />
        </div>

        <!-- Normal item card -->
        <div
          v-else
          class="item-card card-hover"
          :class="{
            collected: storeIsCollected(category, item.id),
            'available-now': isAvailableNow(item),
          }"
          @click="openDetail(item)"
        >
          <StatusCheckbox
            :category="category"
            :status="storeGetEntry(category, item.id)?.status as CollectionStatus | undefined"
            :readonly="!isOwner"
            @cycle="cycleStatus(item)"
          />
          <img
            v-if="itemImageUrl(item)"
            :src="itemImageUrl(item)!"
            :alt="item.name"
            class="item-card-icon"
            loading="lazy"
          />
          <div class="item-card-text">
            <span class="item-card-name">{{ formatName(item.name) }}</span>
            <span v-if="isAchievementCategory" class="item-card-status" :class="{ missing: getAchievementTier(item) === 0 }">
              {{ getAchievementTier(item) > 0 ? `${getAchievementTier(item)} / ${getAchievementNumTiers(item)} tiers` : 'Not started' }}
            </span>
            <span v-else class="item-card-status" :class="{ missing: !getStatusLabel(item) }">{{ getStatusLabel(item) ?? 'Missing' }}</span>
          </div>
          <span v-if="isAvailableNow(item)" class="available-badge" title="Available now">Now</span>
          <Heart v-if="isWishlisted(item)" :size="14" class="wishlist-heart" />
        </div>
      </template>
    </VirtualGrid>

    <!-- Table view (virtualized) -->
    <div v-else class="item-table">
      <div class="table-header">
        <span class="th-check"></span>
        <span class="th-icon"></span>
        <span class="th-name">Name</span>
        <span class="th-status">Status</span>
        <span v-if="isCritter" class="th-available">Available</span>
      </div>
      <VirtualList
        :items="displayItems"
        :item-height="40"
      >
        <template #default="{ item }: { item: GameItem }">
          <div
            class="table-row"
            :class="{ collected: storeIsCollected(category, item.id) }"
            @click="openDetail(item)"
          >
            <span class="td-check">
              <AchievementTierDots
                v-if="isAchievementCategory"
                :num-tiers="getAchievementNumTiers(item)"
                :current-tier="getAchievementTier(item)"
              />
              <StatusCheckbox
                v-else
                :category="category"
                :status="storeGetEntry(category, item.id)?.status as CollectionStatus | undefined"
                :readonly="!isOwner"
                @cycle="cycleStatus(item)"
              />
            </span>
            <span class="td-icon">
              <img v-if="itemImageUrl(item)" :src="itemImageUrl(item)!" :alt="item.name" loading="lazy" />
            </span>
            <span class="td-name">{{ formatName(item.name) }}</span>
            <span class="td-status">
              <template v-if="isAchievementCategory">
                {{ getAchievementTier(item) > 0 ? `${getAchievementTier(item)} / ${getAchievementNumTiers(item)}` : '—' }}
              </template>
              <template v-else>{{ getStatusLabel(item) ?? '—' }}</template>
            </span>
            <span v-if="isCritter" class="td-available">
              <span v-if="isAvailableNow(item)" class="available-badge">Now</span>
            </span>
          </div>
        </template>
      </VirtualList>
    </div>

    <!-- Detail modal -->
    <AchievementDetailModal
      v-if="isAchievementCategory"
      :item="selectedItem"
      :open="modalOpen"
      :context-village-id="villageId ?? undefined"
      @close="modalOpen = false"
    />
    <ItemDetailModal
      v-else
      :item="selectedItem"
      :open="modalOpen"
      :context-village-id="villageId ?? undefined"
      @close="modalOpen = false"
    />
    </template>
  </div>
</template>

<style scoped>

.btn-back {
  display: inline-block;
  padding: var(--space-3) var(--space-6);
  background: var(--accent-primary);
  color: white;
  font-weight: var(--weight-medium);
  font-size: var(--text-base);
  border-radius: var(--radius-blob-subtle);
  text-decoration: none;
}

.village-name-link {
  color: var(--accent-primary);
  text-decoration: none;
}

.village-name-link:hover {
  text-decoration: underline;
}

.subtitle {
  color: var(--accent-text-muted);
  margin: var(--space-1) 0 0;
  font-weight: var(--weight-normal);
}

.collection-header {
  display: flex;
  align-items: center;
  gap: var(--space-6);
  margin-bottom: var(--space-7);
}

.collection-header-flag {
  display: flex;
  flex-shrink: 0;
  border-radius: var(--radius-sm);
  overflow: hidden;
  transition: transform 0.15s;
}

.collection-header-flag:hover {
  transform: scale(1.05);
}

/* Controls */

.collection-controls {
  display: flex;
  gap: var(--space-5);
  align-items: center;
  margin-bottom: var(--space-7);
  flex-wrap: wrap;
}

.control-buttons {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}

.control-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border: none;
  background: var(--accent-surface);
  color: var(--accent-text-muted);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: color 0.15s, background 0.15s;
}

.control-btn:hover, .control-btn.active {
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
}

.control-select {
  padding: var(--space-2) var(--space-3);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 15%, transparent);
  border-radius: var(--radius-sm);
  background: var(--accent-surface);
  color: var(--accent-text);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  outline: none;
  cursor: pointer;
}

/* Achievement cards */

.achievement-card {
  display: flex;
  flex-direction: column;
  background: var(--accent-surface);
  border-radius: var(--radius-blob-subtle);
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
  position: relative;
  height: 100%;
  box-sizing: border-box;
  overflow: hidden;
}


.achievement-card.completed {
  background: color-mix(in srgb, var(--accent-primary) 8%, var(--accent-surface));
}

.ach-card-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5) var(--space-2);
  border-bottom: 1px solid color-mix(in srgb, var(--accent-primary) 10%, transparent);
}

.ach-card-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  color: var(--accent-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}

.ach-card-progress {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-primary);
  flex-shrink: 0;
}

.ach-card-progress.missing {
  color: var(--accent-text-muted);
  opacity: 0.5;
}

.ach-card-stamps {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: var(--space-3) var(--space-5);
}

/* Grid view */


.item-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: var(--space-2);
  padding: 1.2rem var(--space-4) var(--space-5);
  background: var(--accent-surface);
  border-radius: var(--radius-blob-xs);
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
  position: relative;
  height: 100%;
  box-sizing: border-box;
}


.item-card:not(.collected) {
  opacity: 0.6;
}

.item-card:not(.collected):hover {
  opacity: 1;
}

.item-card-icon {
  width: 3.5rem;
  height: 3.5rem;
  object-fit: contain;
  flex-shrink: 0;
}

.item-card-text {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
}

.item-card-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  white-space: normal;
  line-height: 1.3;
  max-width: 100%;
}

.item-card-status {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-primary);
}

.item-card-status.missing {
  color: var(--accent-text-muted);
  opacity: 0.4;
}

.item-card > :deep(.status-checkbox) {
  position: absolute;
  top: 0.3rem;
  left: 0.3rem;
}

.item-card > :deep(.tier-dots) {
  position: absolute;
  top: 0.4rem;
  left: 0.3rem;
}

.wishlist-heart {
  position: absolute;
  top: -0.2rem;
  right: -0.15rem;
  color: var(--color-rose-400);
  fill: var(--color-rose-400);
  transform: rotate(15deg);
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.1));
}

.available-badge {
  position: absolute;
  top: 0.3rem;
  right: 0.3rem;
  font-size: 0.55rem;
  font-weight: var(--weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  padding: 0.1rem var(--space-1);
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}

/* Table view */

.item-table {
  width: 100%;
}

.table-header,
.table-row {
  display: grid;
  grid-template-columns: 2.5rem 2.5rem 1fr 6rem;
  align-items: center;
}

.table-header {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-text-muted);
  padding: var(--space-2) var(--space-3);
  margin-bottom: var(--space-1);
}

.table-row {
  cursor: pointer;
  transition: background 0.15s;
  padding: var(--space-2) var(--space-3);
  background: var(--accent-surface);
  border-radius: var(--radius-sm);
}

.table-row:hover {
  background: color-mix(in srgb, var(--accent-primary) 4%, transparent);
}

.table-row.collected {
  opacity: 0.6;
}

.table-row.collected:hover {
  opacity: 1;
}

.table-row > span {
  font-size: var(--text-base);
  font-weight: var(--weight-normal);
  color: var(--accent-text);
}

.td-icon img {
  width: 1.5rem;
  height: 1.5rem;
  object-fit: contain;
}

.td-status {
  font-size: var(--text-sm);
  color: var(--accent-primary);
}
</style>
