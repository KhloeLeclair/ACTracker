<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Modal } from '@/components/ui/modal'
import { useVillageStore } from '@/stores/village'
import { useCollectionStore } from '@/stores/collection'
import { useVillageCacheStore } from '@/stores/villageCache'
import { collections as collectionsApi } from '@/lib/api'
import { useItemName } from '@/composables/useItemName'
import { CATEGORY_LABELS, CATEGORY_STATUSES, STATUS_LABELS } from '@shared/constants'
import type { GameItem, ItemCategory, CollectionStatus, CollectionEntry } from '@shared/types'
import { itemImageUrl, artImageUrl } from '@shared/item-image'
import { Check, Circle, MapPin, Heart, Users } from 'lucide-vue-next'
import TimelineBar from './TimelineBar.vue'

const props = defineProps<{
  item: GameItem | null
  open: boolean
  contextVillageId?: string // village being viewed — shown first in the modal
}>()

const emit = defineEmits<{
  close: []
}>()

const villageStore = useVillageStore()
const collectionStore = useCollectionStore()
const villageCache = useVillageCacheStore()
const { formatName } = useItemName()

import { itemStatusCache, itemStatusKey } from './itemStatusCache'

const category = computed(() => props.item?.category as ItemCategory | undefined)
const data = computed(() => (props.item?.data ?? {}) as Record<string, unknown>)
const statuses = computed(() => category.value ? CATEGORY_STATUSES[category.value] : [])

// ── Per-village collection state (single combined fetch) ──

const allVillageEntries = ref<Map<string, CollectionEntry>>(new Map())
const loadingEntries = ref(false)

interface FriendGroup {
  friendId: string
  friendName: string
  friendImage: string | null
  villages: Array<{
    villageId: string
    villageName: string
    status: CollectionStatus | null
    wishlisted: boolean
  }>
}

const friendGroups = ref<FriendGroup[]>([])

// Exclude the primary village (the one shown at the top) from friend groups
// so we don't show it twice when viewing a friend's village directly.
const visibleFriendGroups = computed<FriendGroup[]>(() => {
  const primary = primaryVillageId.value
  if (!primary) return friendGroups.value
  return friendGroups.value
    .map(g => ({ ...g, villages: g.villages.filter(v => v.villageId !== primary) }))
    .filter(g => g.villages.length > 0)
})
const loadingFriends = ref(false)

// Single fetch: user's villages + friend villages in one API call. Uses the
// session cache for instant re-open with a background refresh (SWR) so the
// modal never blocks on a round-trip when the user reopens it.
function applyStatusResult(
  result: Awaited<ReturnType<typeof collectionsApi.itemStatus>>,
  cat: ItemCategory,
  itemId: string,
) {
  const entries = new Map<string, CollectionEntry>()
  for (const v of result.myVillages) {
    if (v.status || v.wishlisted) {
      entries.set(v.villageId, {
        id: '',
        villageId: v.villageId,
        category: cat,
        itemId,
        status: v.status,
        wishlisted: v.wishlisted,
        tier: v.tier,
        metadata: v.metadata,
      } as CollectionEntry)
    }
  }
  for (const fv of result.friendVillages) {
    if (fv.status || fv.wishlisted) {
      entries.set(fv.villageId, {
        id: '',
        villageId: fv.villageId,
        category: cat,
        itemId,
        status: fv.status,
        wishlisted: fv.wishlisted,
        tier: null,
        metadata: null,
      } as CollectionEntry)
    }
  }
  allVillageEntries.value = entries

  const groupMap = new Map<string, FriendGroup>()
  for (const fv of result.friendVillages) {
    if (!groupMap.has(fv.friendId)) {
      groupMap.set(fv.friendId, {
        friendId: fv.friendId,
        friendName: fv.friendName,
        friendImage: fv.friendImage,
        villages: [],
      })
    }
    groupMap.get(fv.friendId)!.villages.push({
      villageId: fv.villageId,
      villageName: fv.villageName,
      status: fv.status as CollectionStatus | null,
      wishlisted: fv.wishlisted,
    })
  }
  friendGroups.value = [...groupMap.values()]
}

watch([() => props.open, () => props.item?.id], async ([open, itemId]) => {
  if (!open || !itemId || !category.value) {
    allVillageEntries.value = new Map()
    friendGroups.value = []
    return
  }

  const cat = category.value
  const key = itemStatusKey(cat, itemId)
  const cached = itemStatusCache.get(key)
  if (cached) {
    applyStatusResult(cached, cat, itemId)
    loadingEntries.value = false
    loadingFriends.value = false
  } else {
    loadingEntries.value = true
    loadingFriends.value = true
  }

  try {
    const result = await collectionsApi.itemStatus(cat, itemId)
    itemStatusCache.set(key, result)
    if (props.open && props.item?.id === itemId) {
      applyStatusResult(result, cat, itemId)
    }
  } catch {
    if (!cached) {
      allVillageEntries.value = new Map()
      friendGroups.value = []
    }
  } finally {
    loadingEntries.value = false
    loadingFriends.value = false
  }
}, { immediate: true })

function getVillageEntry(villageId: string): CollectionEntry | undefined {
  return allVillageEntries.value.get(villageId)
}

function getVillageStatus(villageId: string): CollectionStatus | undefined {
  const entry = getVillageEntry(villageId)
  return entry?.status as CollectionStatus | undefined ?? undefined
}

function isVillageWishlisted(villageId: string): boolean {
  return getVillageEntry(villageId)?.wishlisted ?? false
}

// ── Status management per village ──

async function setStatusForVillage(villageId: string, status: CollectionStatus) {
  if (!props.item || !category.value) return

  const current = getVillageStatus(villageId)
  const wishlisted = isVillageWishlisted(villageId)

  if (current === status) {
    // Clear status
    if (wishlisted) {
      const updated = await collectionsApi.set(villageId, {
        category: category.value,
        itemId: props.item.id,
        status: null as any,
        wishlisted: true,
      })
      allVillageEntries.value.set(villageId, updated)
    } else {
      await collectionsApi.remove(villageId, category.value, props.item.id)
      allVillageEntries.value.delete(villageId)
    }
  } else {
    const entry = await collectionsApi.set(villageId, {
      category: category.value,
      itemId: props.item.id,
      status,
      wishlisted,
    })
    allVillageEntries.value.set(villageId, entry)
  }

  // Mirror the change into the shared collection store so other pages react.
  const entry = allVillageEntries.value.get(villageId)
  if (entry) {
    collectionStore.upsertEntry(entry)
  } else {
    collectionStore.removeEntry(villageId, category.value, props.item.id)
  }

  // Trigger reactivity
  allVillageEntries.value = new Map(allVillageEntries.value)
}

async function toggleWishlistForVillage(villageId: string) {
  if (!props.item || !category.value) return

  const entry = getVillageEntry(villageId)
  const newWishlisted = !isVillageWishlisted(villageId)

  if (entry) {
    if (!newWishlisted && !entry.status) {
      await collectionsApi.remove(villageId, category.value, props.item.id)
      allVillageEntries.value.delete(villageId)
    } else {
      const updated = await collectionsApi.set(villageId, {
        category: category.value,
        itemId: props.item.id,
        status: entry.status as any,
        wishlisted: newWishlisted,
      })
      allVillageEntries.value.set(villageId, updated)
    }
  } else {
    const created = await collectionsApi.set(villageId, {
      category: category.value,
      itemId: props.item.id,
      status: null as any,
      wishlisted: true,
    })
    allVillageEntries.value.set(villageId, created)
  }

  // Mirror into the shared collection store
  const updatedEntry = allVillageEntries.value.get(villageId)
  if (updatedEntry) {
    collectionStore.upsertEntry(updatedEntry)
  } else {
    collectionStore.removeEntry(villageId, category.value, props.item.id)
  }

  allVillageEntries.value = new Map(allVillageEntries.value)
}

// Primary village = context village if set, otherwise active village
const primaryVillageId = computed(() =>
  props.contextVillageId ?? villageStore.villages[0]?.id ?? null
)
const primaryDisplayName = computed(() => {
  if (!primaryVillageId.value) return null
  return villageCache.getName(primaryVillageId.value)
})

// Ensure the village info is resolved when the modal opens
watch([() => props.open, primaryVillageId], ([open, vId]) => {
  if (open && vId) villageCache.resolve(vId)
}, { immediate: true })

const primaryVillageStatus = computed(() => {
  if (!primaryVillageId.value) return undefined
  return getVillageStatus(primaryVillageId.value)
})
const primaryVillageWishlisted = computed(() => {
  if (!primaryVillageId.value) return false
  return isVillageWishlisted(primaryVillageId.value)
})
const primaryIsOwned = computed(() => {
  if (!primaryVillageId.value) return false
  return villageStore.villages.some(v => v.id === primaryVillageId.value)
})

// Other villages = all user villages except the primary one
const otherVillages = computed(() =>
  villageStore.villages.filter(v => v.id !== primaryVillageId.value)
)

// Availability data for critters
const isCritter = computed(() => ['bug', 'fish', 'sea_creature'].includes(category.value ?? ''))
const hemisphere = computed(() => villageStore.villages.find(v => v.id === primaryVillageId.value)?.hemisphere ?? 'north')

const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const currentMonth = new Date().getMonth() + 1

const availableMonths = computed(() => {
  if (!isCritter.value) return []
  const key = hemisphere.value === 'north' ? 'north_months' : 'south_months'
  return (data.value[key] as number[]) ?? []
})

const timesByMonth = computed(() => {
  if (!isCritter.value) return {}
  const key = hemisphere.value === 'north' ? 'north_times' : 'south_times'
  return (data.value[key] as Record<number, string>) ?? {}
})

// Both hemispheres for detail display
const northMonths = computed(() => (data.value.north_months as number[]) ?? [])
const southMonths = computed(() => (data.value.south_months as number[]) ?? [])
const northTimes = computed(() => (data.value.north_times as Record<number, string>) ?? {})
const southTimes = computed(() => (data.value.south_times as Record<number, string>) ?? {})

const currentTimeString = computed(() => {
  return timesByMonth.value[currentMonth] ?? null
})

const spawnRate = computed(() => data.value.spawn_rates ?? null)
const catchDifficulty = computed(() => data.value.catch_difficulty ?? null)

// Art comparison — only paintings have artImageUrl output. Sculptures fall
// through to null here, so the comparison section is skipped entirely.
const realArtUrl = computed(() => props.item ? artImageUrl(props.item, 'real') : null)
const fakeArtUrl = computed(() => props.item ? artImageUrl(props.item, 'fake') : null)
const artist = computed(() => data.value.artist as string | null ?? null)
const realTitle = computed(() => data.value.real_title as string | null ?? null)

// Active tab. Reset to 'villages' (the primary action tab) every time the
// modal opens or the item changes — no cross-modal state persistence.
const activeTab = ref<'villages' | 'details'>('villages')
watch([() => props.open, () => props.item?.id], () => { activeTab.value = 'villages' })
</script>

<template>
  <Modal :open="open" @close="emit('close')">
    <div v-if="item" class="item-detail">
      <!-- Header: image + title row with inline category badge -->
      <div class="item-header">
        <img
          v-if="itemImageUrl(item)"
          :src="itemImageUrl(item)!"
          :alt="item.name"
          class="item-image"
          loading="lazy"
        />
        <div class="item-header-text flex-min">
          <div class="item-title-row">
            <h2>{{ formatName(item.name) }}</h2>
            <span class="item-category-badge">{{ CATEGORY_LABELS[category!] }}</span>
          </div>
          <span v-if="artist" class="item-artist">{{ realTitle ? `${realTitle} · ${artist}` : artist }}</span>
        </div>
      </div>

      <!-- Tabs -->
      <div class="item-tabs" role="tablist">
        <button
          type="button"
          class="item-tab"
          :class="{ active: activeTab === 'villages' }"
          role="tab"
          :aria-selected="activeTab === 'villages'"
          @click="activeTab = 'villages'"
        >
          Villages
        </button>
        <button
          type="button"
          class="item-tab"
          :class="{ active: activeTab === 'details' }"
          role="tab"
          :aria-selected="activeTab === 'details'"
          @click="activeTab = 'details'"
        >
          Details
        </button>
      </div>

      <!-- Villages tab: all collection state -->
      <div v-show="activeTab === 'villages'" class="item-tab-panel" role="tabpanel">

      <!-- Primary village status (prominent) -->
      <div v-if="primaryVillageId && statuses.length > 0" class="item-status-section">
        <h3>
          <MapPin :size="12" />
          {{ primaryDisplayName }}
        </h3>
        <div v-if="primaryIsOwned" class="status-buttons">
          <button
            v-for="status in statuses"
            :key="status"
            class="status-btn"
            :class="{ active: primaryVillageStatus === status }"
            @click="setStatusForVillage(primaryVillageId!, status)"
          >
            <Check v-if="primaryVillageStatus === status" :size="14" />
            <Circle v-else :size="14" />
            {{ STATUS_LABELS[status] }}
          </button>
          <button
            class="status-btn wishlist-btn"
            :class="{ active: primaryVillageWishlisted }"
            @click="toggleWishlistForVillage(primaryVillageId!)"
          >
            <Heart :size="14" />
            Wishlist
          </button>
        </div>
        <div v-else class="status-readonly">
          <span v-if="primaryVillageStatus" class="status-tag">{{ STATUS_LABELS[primaryVillageStatus] }}</span>
          <span v-else class="status-tag missing">Not collected</span>
          <span v-if="primaryVillageWishlisted" class="status-tag wishlisted-tag">
            <Heart :size="12" /> Wishlisted
          </span>
        </div>
      </div>

      <!-- Other villages (compact) -->
      <div v-if="otherVillages.length > 0 && statuses.length > 0" class="item-other-villages">
        <h3><MapPin :size="12" /> Other Villages</h3>
        <div
          v-for="village in otherVillages"
          :key="village.id"
          class="other-village-row"
        >
          <RouterLink :to="`/v/${village.id}`" class="other-village-name" @click="emit('close')">{{ village.name }}</RouterLink>
          <div class="status-buttons compact">
            <button
              v-for="status in statuses"
              :key="status"
              class="status-btn-sm"
              :class="{ active: getVillageStatus(village.id) === status }"
              @click="setStatusForVillage(village.id, status)"
            >
              <Check v-if="getVillageStatus(village.id) === status" :size="12" />
              <Circle v-else :size="12" />
              {{ STATUS_LABELS[status] }}
            </button>
            <button
              class="status-btn-sm wishlist-sm"
              :class="{ active: isVillageWishlisted(village.id) }"
              @click="toggleWishlistForVillage(village.id)"
            >
              <Heart :size="12" />
            </button>
          </div>
        </div>
      </div>

      <!-- Friend statuses -->
      <div v-if="visibleFriendGroups.length > 0" class="item-friends-section">
        <h3><Users :size="12" /> Friends</h3>
        <div v-for="group in visibleFriendGroups" :key="group.friendId" class="friend-group">
          <div class="friend-group-header">
            <img
              v-if="group.friendImage"
              :src="group.friendImage"
              :alt="group.friendName"
              class="friend-avatar"
            />
            <span class="friend-group-name">{{ group.friendName }}</span>
          </div>
          <div
            v-for="v in group.villages"
            :key="v.villageId"
            class="friend-village-row"
          >
            <RouterLink
              :to="`/v/${v.villageId}`"
              class="friend-village-link"
              @click="emit('close')"
            >
              {{ v.villageName }}
            </RouterLink>
            <span class="friend-status" :class="{ collected: v.status }">
              {{ v.status ? 'Has it' : 'Missing' }}
            </span>
          </div>
        </div>
      </div>
      <div v-else-if="loadingFriends" class="item-friends-section">
        <h3><Users :size="12" /> Friends</h3>
        <p class="loading-text">Loading...</p>
      </div>

      </div>
      <!-- Details tab: reference / read-only info -->
      <div v-show="activeTab === 'details'" class="item-tab-panel" role="tabpanel">

      <!-- Availability chart for critters -->
      <div v-if="isCritter" class="item-availability">
        <h3>Availability</h3>

        <!-- Current time of day timeline -->
        <div v-if="currentTimeString" class="availability-timeline">
          <span class="timeline-label">{{ currentTimeString }}</span>
          <TimelineBar :time-string="currentTimeString" :show-now-marker="true" />
        </div>

        <!-- Northern hemisphere months -->
        <div class="hemisphere-section">
          <span class="hemisphere-label">Northern</span>
          <div class="month-grid">
            <div
              v-for="(name, idx) in monthNames"
              :key="'n-' + idx"
              class="month-cell"
              :class="{
                available: northMonths.includes(idx + 1),
                current: idx + 1 === currentMonth && hemisphere === 'north',
              }"
              :title="northTimes[idx + 1] ?? 'Not available'"
            >
              <span class="month-label">{{ name }}</span>
              <span v-if="northMonths.includes(idx + 1)" class="month-time">
                {{ northTimes[idx + 1] === 'All day' ? 'All day' : northTimes[idx + 1] ?? '' }}
              </span>
            </div>
          </div>
        </div>

        <!-- Southern hemisphere months -->
        <div class="hemisphere-section">
          <span class="hemisphere-label">Southern</span>
          <div class="month-grid">
            <div
              v-for="(name, idx) in monthNames"
              :key="'s-' + idx"
              class="month-cell"
              :class="{
                available: southMonths.includes(idx + 1),
                current: idx + 1 === currentMonth && hemisphere === 'south',
              }"
              :title="southTimes[idx + 1] ?? 'Not available'"
            >
              <span class="month-label">{{ name }}</span>
              <span v-if="southMonths.includes(idx + 1)" class="month-time">
                {{ southTimes[idx + 1] === 'All day' ? 'All day' : southTimes[idx + 1] ?? '' }}
              </span>
            </div>
          </div>
        </div>

        <!-- Spawn rate -->
        <div v-if="spawnRate" class="availability-meta">
          <span>Spawn Rate: {{ spawnRate }}</span>
          <span v-if="catchDifficulty">Difficulty: {{ catchDifficulty }}</span>
        </div>
      </div>

      <!-- Art comparison: real + fake (or just real) for wall paintings -->
      <div v-if="realArtUrl" class="art-comparison" :class="{ 'has-fake': fakeArtUrl }">
        <figure class="art-figure">
          <img :src="realArtUrl" :alt="`${item.name} — real`" loading="lazy" />
          <figcaption>Real</figcaption>
        </figure>
        <figure v-if="fakeArtUrl" class="art-figure fake">
          <img :src="fakeArtUrl" :alt="`${item.name} — fake`" loading="lazy" />
          <figcaption>Fake</figcaption>
        </figure>
      </div>

      <!-- Game data -->
      <div class="item-data">
        <h3>Details</h3>
        <dl class="data-grid">
          <template v-if="data.sell_price != null">
            <dt>Sell Price</dt>
            <dd>{{ data.sell_price }} Bells</dd>
          </template>
          <template v-if="data.buy_price != null">
            <dt>Buy Price</dt>
            <dd>{{ data.buy_price }} Bells</dd>
          </template>
          <template v-if="data.location">
            <dt>Location</dt>
            <dd>{{ data.location }}</dd>
          </template>
          <template v-if="data.shadow">
            <dt>Shadow</dt>
            <dd>{{ data.shadow }}</dd>
          </template>
          <template v-if="data.movement_speed">
            <dt>Speed</dt>
            <dd>{{ data.movement_speed }}</dd>
          </template>
          <template v-if="data.weather">
            <dt>Weather</dt>
            <dd>{{ data.weather }}</dd>
          </template>
          <template v-if="data.source">
            <dt>Source</dt>
            <dd>{{ data.source }}</dd>
          </template>
          <template v-if="data.species">
            <dt>Species</dt>
            <dd>{{ data.species }}</dd>
          </template>
          <template v-if="data.personality">
            <dt>Personality</dt>
            <dd>{{ data.personality }}</dd>
          </template>
          <template v-if="data.fossil_group">
            <dt>Fossil Group</dt>
            <dd>{{ data.fossil_group }}</dd>
          </template>
          <template v-if="data.real_title">
            <dt>Real Title</dt>
            <dd>{{ data.real_title }}</dd>
          </template>
          <template v-if="data.artist">
            <dt>Artist</dt>
            <dd>{{ data.artist }}</dd>
          </template>
          <template v-if="data.has_fake">
            <dt>Has Fake</dt>
            <dd>Yes</dd>
          </template>
          <template v-if="data.sound_type">
            <dt>Sound</dt>
            <dd>{{ data.sound_type }}</dd>
          </template>
          <template v-if="data.materials">
            <dt>Materials</dt>
            <dd>
              <span v-for="(mat, i) in (data.materials as any[])" :key="i">
                {{ mat.count }}x {{ mat.item }}<template v-if="i < (data.materials as any[]).length - 1">, </template>
              </span>
            </dd>
          </template>
          <template v-if="data.size">
            <dt>Size</dt>
            <dd>{{ data.size }}</dd>
          </template>
          <template v-if="data.color1">
            <dt>Color</dt>
            <dd>{{ data.color1 }}<template v-if="data.color2 && data.color2 !== data.color1"> / {{ data.color2 }}</template></dd>
          </template>
          <template v-if="data.hha_base">
            <dt>HHA Points</dt>
            <dd>{{ data.hha_base }}</dd>
          </template>
          <template v-if="data.catch_difficulty">
            <dt>Difficulty</dt>
            <dd>{{ data.catch_difficulty }}</dd>
          </template>
          <template v-if="data.vision">
            <dt>Vision</dt>
            <dd>{{ data.vision }}</dd>
          </template>
          <template v-if="data.hobby">
            <dt>Hobby</dt>
            <dd>{{ data.hobby }}</dd>
          </template>
          <template v-if="data.catchphrase">
            <dt>Catchphrase</dt>
            <dd>"{{ data.catchphrase }}"</dd>
          </template>
          <template v-if="data.favorite_song">
            <dt>Favorite Song</dt>
            <dd>{{ data.favorite_song }}</dd>
          </template>
          <template v-if="data.tag">
            <dt>Tag</dt>
            <dd>{{ data.tag }}</dd>
          </template>
          <template v-if="data.catalog && data.catalog !== 'NA'">
            <dt>Catalog</dt>
            <dd>{{ data.catalog }}</dd>
          </template>
          <template v-if="data.subcategory">
            <dt>Subcategory</dt>
            <dd>{{ data.subcategory }}</dd>
          </template>
        </dl>
      </div>

      </div><!-- /details tab -->
    </div>
  </Modal>
</template>

<style scoped>
.item-detail {
  display: flex;
  flex-direction: column;
  gap: var(--space-7);
}

/* Tab bar below the header */
.item-tabs {
  display: flex;
  gap: var(--space-1);
  border-bottom: 1.5px solid color-mix(in srgb, var(--accent-primary) 15%, transparent);
}

.item-tab {
  background: none;
  border: none;
  padding: var(--space-3) var(--space-6);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  cursor: pointer;
  border-bottom: 2px solid transparent;
  margin-bottom: -1.5px; /* overlap the container border-bottom */
  transition: color 0.15s, border-color 0.15s;
}

.item-tab:hover {
  color: var(--accent-text);
}

.item-tab.active {
  color: var(--accent-primary);
  border-bottom-color: var(--accent-primary);
}

.item-tab-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-7);
}

.item-header {
  display: flex;
  align-items: center;
  gap: var(--space-6);
}

.item-image {
  width: 4rem;
  height: 4rem;
  object-fit: contain;
  flex-shrink: 0;
}


.item-title-row {
  display: flex;
  align-items: baseline;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.item-header-text h2 {
  font-size: var(--text-2xl);
  font-weight: var(--weight-heavy);
  margin: 0;
}

.item-category-badge {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  padding: 0.15rem var(--space-2);
  border-radius: var(--radius-sm);
}

.item-artist {
  display: block;
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  margin-top: var(--space-1);
  font-style: italic;
}

/* Art comparison (real + fake painting side-by-side) */

.art-comparison {
  display: flex;
  gap: var(--space-5);
  justify-content: center;
}

.art-comparison.has-fake {
  justify-content: space-between;
}

.art-figure {
  flex: 1;
  margin: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.art-figure img {
  width: 100%;
  max-width: 14rem;
  max-height: 14rem;
  object-fit: contain;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--accent-text-muted) 6%, transparent);
  padding: var(--space-2);
}

.art-figure figcaption {
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-primary);
  padding: 0.15rem var(--space-3);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  border-radius: var(--radius-sm);
}

.art-figure.fake figcaption {
  color: var(--color-rose-500, #d94a6f);
  background: color-mix(in srgb, var(--color-rose-400, #f3a8b8) 14%, transparent);
}

/* Active village status */

.item-status-section h3,
.item-other-villages h3,
.item-friends-section h3 {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  margin: 0 0 var(--space-3);
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.status-readonly {
  display: flex;
  gap: var(--space-2);
}

.status-tag {
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-sm);
}

.status-tag.missing {
  color: var(--accent-text-muted);
  background: color-mix(in srgb, var(--accent-text-muted) 8%, transparent);
}

.wishlisted-tag {
  color: var(--color-rose-400);
  background: color-mix(in srgb, var(--color-rose-400) 10%, transparent);
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.wishlisted-tag :deep(svg) {
  fill: currentColor;
}

/* Other villages (compact) */

.other-village-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) 0;
  border-bottom: 1px solid color-mix(in srgb, var(--accent-text-muted) 12%, transparent);
}

.other-village-row:last-child {
  border-bottom: none;
}

.other-village-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
}

.status-btn-sm {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  border: 1.5px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  background: none;
  color: var(--accent-text-muted);
  font-family: var(--font-sans);
  font-size: var(--text-2xs);
  font-weight: var(--weight-normal);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.15s;
}

.status-btn-sm:hover {
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.status-btn-sm.active {
  background: var(--accent-primary);
  border-color: var(--accent-primary);
  color: white;
}

.wishlist-sm {
  border-color: color-mix(in srgb, var(--color-rose-400) 20%, transparent);
}

.wishlist-sm:hover {
  border-color: var(--color-rose-400);
  color: var(--color-rose-400);
}

.wishlist-sm.active {
  background: var(--color-rose-400);
  border-color: var(--color-rose-400);
  color: white;
}

.wishlist-sm.active :deep(svg) {
  fill: currentColor;
}

.status-buttons.compact {
  gap: var(--space-1);
}

.status-buttons {
  display: flex;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.status-btn {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  background: none;
  color: var(--accent-text-muted);
  font-family: var(--font-sans);
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  border-radius: var(--radius-blob-xs);
  cursor: pointer;
  transition: all 0.15s;
}

.status-btn:hover {
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.status-btn.active {
  background: var(--accent-primary);
  border-color: var(--accent-primary);
  color: white;
}

.wishlist-btn {
  border-color: color-mix(in srgb, var(--color-rose-400) 25%, transparent);
}

.wishlist-btn:hover {
  border-color: var(--color-rose-400);
  color: var(--color-rose-400);
}

.wishlist-btn.active {
  background: var(--color-rose-400);
  border-color: var(--color-rose-400);
  color: white;
}

.wishlist-btn.active :deep(svg) {
  fill: currentColor;
}

/* Friends section */

.friend-group {
  margin-bottom: var(--space-3);
}

.friend-group-header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-1);
}

.friend-group-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
}

.friend-avatar {
  width: 1.25rem;
  height: 1.25rem;
  border-radius: var(--radius-full);
}

.friend-village-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-2) 0 var(--space-2) 1.65rem;
  border-bottom: 1px solid color-mix(in srgb, var(--accent-text-muted) 12%, transparent);
}

.friend-village-row:last-child {
  border-bottom: none;
}

.friend-village-link {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  text-decoration: none;
}

.friend-village-link:hover {
  color: var(--accent-primary);
}

.other-village-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  text-decoration: none;
}

.other-village-name:hover {
  color: var(--accent-primary);
}

.friend-status {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  opacity: 0.5;
}

.friend-status.collected {
  color: var(--accent-primary);
  opacity: 1;
}

.loading-text {
  font-size: var(--text-sm);
  color: var(--accent-text-muted);
  margin: 0;
}

/* Availability chart */

.item-availability h3 {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  margin: 0 0 var(--space-3);
}

.availability-timeline {
  margin-bottom: var(--space-5);
}

.timeline-label {
  display: block;
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text);
  margin-bottom: var(--space-1);
}

.hemisphere-section {
  margin-bottom: var(--space-4);
}

.hemisphere-label {
  display: block;
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-text-muted);
  margin-bottom: var(--space-1);
}

.availability-meta {
  display: flex;
  gap: var(--space-6);
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  margin-top: var(--space-1);
}

.month-grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: var(--space-1);
}

.month-cell {
  text-align: center;
  padding: var(--space-2) var(--space-1);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--accent-text-muted) 8%, transparent);
  opacity: 0.4;
}

.month-cell.available {
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  opacity: 1;
}

.month-cell.current {
  outline: 2px solid var(--accent-primary);
  outline-offset: -1px;
}

.month-label {
  display: block;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
}

.month-time {
  display: block;
  font-size: 0.55rem;
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  margin-top: 0.1rem;
  line-height: 1.2;
}

/* Game data */

.item-data h3 {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  margin: 0 0 var(--space-3);
}

.data-grid {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--space-1) var(--space-5);
  margin: 0;
}

.data-grid dt {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
}

.data-grid dd {
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-text);
  margin: 0;
}
</style>
