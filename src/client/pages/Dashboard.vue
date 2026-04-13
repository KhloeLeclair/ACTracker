<script setup lang="ts">
import { computed, watch, ref, onMounted, onUnmounted } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { useVillageStore } from '@/stores/village'
import { useCollectionStore } from '@/stores/collection'
import { useTurnipsStore } from '@/stores/turnips'
import { useItemStore } from '@/stores/items'
import { items as itemsApi, profile as profileApi, type TurnipWeek } from '@/lib/api'
import { readCache, writeCache } from '@/lib/persistent-cache'
import { DASHBOARD_SECTIONS, resolveLayout, getSectionDef } from '@/lib/dashboard-sections'
import type { UserProfile } from '@shared/types'
import draggable from 'vuedraggable'
import { CATEGORY_LABELS } from '@shared/constants'
import type { ItemCategory, GameItem, Village } from '@shared/types'
import { AlertTriangle, MapPin, Globe, Clock, Cake, Calendar, Sparkles, LogOut, CloudRain, Sun as SunIcon, TrendingUp, Settings2, GripVertical, Eye, EyeOff, Check } from 'lucide-vue-next'
import { forecastDay, getCurrentGameDate, Hemisphere, Weather } from '@shared/weather'
import { itemImageUrl } from '@shared/item-image'
import { parseTimeRange, isAvailableAtHour } from '@/lib/time-utils'
import { getActiveEvents, formatEventDate, type GameEvent } from '@/lib/events'
import ItemDetailModal from '@/components/collection/ItemDetailModal.vue'
import DailyChecklist from '@/components/dashboard/DailyChecklist.vue'
import WeatherSummary from '@/components/dashboard/WeatherSummary.vue'
import TurnipCard from '@/components/turnips/TurnipCard.vue'
import TimelineBar from '@/components/collection/TimelineBar.vue'

const villageStore = useVillageStore()
const collectionStore = useCollectionStore()
const turnipsStore = useTurnipsStore()
const itemStore = useItemStore()

// Load collection data for every village via the shared store — data persists
// across routes and flows from live updates automatically.
watch(() => villageStore.loaded, (loaded) => {
  if (loaded) {
    collectionStore.fetchForVillages(villageStore.villages.map(v => v.id))
  }
}, { immediate: true })

// Reactive list of villages with their collected-by-category map from the store.
const villageData = computed(() =>
  villageStore.villages.map(village => ({
    village,
    collectedByCategory: collectionStore.collectedByCategory(village.id),
  })),
)

// Only villages with a saved weather seed get a weather summary
const villagesWithWeather = computed(() =>
  villageStore.villages.filter(v => v.weatherSeed != null),
)

// ── Turnip rows (current week only) ──
// Delegated to the shared turnips store so Dashboard doesn't refetch every
// mount / tab switch. 404s are normal — they land as null in the store.
const turnipWeeks = ref<Map<string, TurnipWeek>>(new Map())

watch(
  () => villageStore.villages.map((v) => v.id).join(','),
  async () => {
    turnipWeeks.value = await turnipsStore.fetchCurrentWeekForVillages(
      villageStore.villages.map((v) => v.id),
    )
  },
  { immediate: true },
)

const villagesWithTurnips = computed(() =>
  villageStore.villages.filter((v) => turnipWeeks.value.has(v.id)),
)

// Village colors for multi-village indicators
const VILLAGE_COLORS = [
  'var(--accent-primary)',
  'var(--color-sky-400)',
  'var(--color-gold-500)',
  'var(--color-rose-400)',
  '#8b5cf6',
  '#f97316',
]

function villageColor(idx: number): string {
  return VILLAGE_COLORS[idx % VILLAGE_COLORS.length]
}

// ── Available now ──

const selectedHemisphere = useLocalStorage<'north' | 'south'>('actracker-hemisphere', 'north')
const availableNow = ref<GameItem[]>([])
const leavingSoon = ref<Set<string>>(new Set())
const newlyAvailable = ref<Set<string>>(new Set())
const availableLoading = ref(false)

const currentMonth = new Date().getMonth() + 1
const monthName = new Date().toLocaleString('default', { month: 'long' })

// Persistent per-hemisphere+month cache. Survives reloads; invalidated at the
// month rollover because the key changes. 30-day TTL as a safety net in case
// the items table changes on deploy.
interface AvailableBlob { items: GameItem[]; leavingSoon: string[]; newlyAvailable: string[] }
const AVAILABLE_VERSION = 1
const AVAILABLE_TTL = 30 * 24 * 60 * 60 * 1000
const availableMem = new Map<string, AvailableBlob>()

async function fetchAvailableNow() {
  const cacheKey = `${selectedHemisphere.value}-${currentMonth}`

  let cached = availableMem.get(cacheKey)
  if (!cached) {
    const persisted = readCache<AvailableBlob>(`available-${cacheKey}`, AVAILABLE_VERSION)
    if (persisted) {
      availableMem.set(cacheKey, persisted)
      cached = persisted
    }
  }
  if (cached) {
    availableNow.value = cached.items
    leavingSoon.value = new Set(cached.leavingSoon)
    newlyAvailable.value = new Set(cached.newlyAvailable)
    return
  }

  availableLoading.value = true
  try {
    const result = await itemsApi.available(selectedHemisphere.value, currentMonth)
    const blob: AvailableBlob = {
      items: result.items.sort((a, b) => a.name.localeCompare(b.name)),
      leavingSoon: result.leavingSoon,
      newlyAvailable: result.newlyAvailable,
    }
    availableNow.value = blob.items
    leavingSoon.value = new Set(blob.leavingSoon)
    newlyAvailable.value = new Set(blob.newlyAvailable)
    availableMem.set(cacheKey, blob)
    writeCache(`available-${cacheKey}`, AVAILABLE_VERSION, blob, AVAILABLE_TTL)
  } finally {
    availableLoading.value = false
  }
}

watch(selectedHemisphere, () => fetchAvailableNow(), { immediate: true })

const availableByCategory = computed(() => {
  const map = new Map<ItemCategory, GameItem[]>()
  for (const item of availableNow.value) {
    if (!map.has(item.category as ItemCategory)) map.set(item.category as ItemCategory, [])
    map.get(item.category as ItemCategory)!.push(item)
  }
  return map
})

const leavingSoonCount = computed(() => leavingSoon.value.size)
const newlyAvailableCount = computed(() => newlyAvailable.value.size)

// Check which villages have caught a critter
function villageCaughtStatus(itemId: string, category: ItemCategory): { village: Village; caught: boolean }[] {
  return villageData.value.map(vd => ({
    village: vd.village,
    caught: vd.collectedByCategory.get(category)?.has(itemId) ?? false,
  }))
}

// Hide collected filter — persisted. '' = show all, 'any' = hide any village, villageId = hide that one
const hideCollectedVillageId = useLocalStorage<string>('actracker-hide-collected', '')

// Weather filter — persisted. Controls whether the available critters list
// is restricted by weather condition. Values:
//   'any'        — no filter (default)
//   'rain'       — only critters that spawn while raining
//   'clear'      — only critters that spawn while not raining
//   'current:ID' — resolve to 'rain' or 'clear' based on that village's
//                   current weather right now. Village ID must belong to a
//                   village with a weather seed.
const weatherFilter = useLocalStorage<string>('actracker-weather-filter', 'any')

// Minute tick used for hour boundary reactivity on the "current" filter —
// when the village's current weather changes hours, the filter re-evaluates.
const nowTick = ref(0)
let nowInterval: ReturnType<typeof setInterval> | null = null
onMounted(() => { nowInterval = setInterval(() => { nowTick.value++ }, 60_000) })
onUnmounted(() => { if (nowInterval) clearInterval(nowInterval) })

// Resolve `weatherFilter` into an effective "is raining" signal:
//   null  → no filter
//   true  → only raining-compatible critters
//   false → only clear-compatible critters
const effectiveRainFilter = computed<null | boolean>(() => {
  void nowTick.value
  const f = weatherFilter.value
  if (f === 'any') return null
  if (f === 'rain') return true
  if (f === 'clear') return false
  if (f.startsWith('current:')) {
    const villageId = f.slice('current:'.length)
    const village = villageStore.villages.find(v => v.id === villageId)
    if (!village?.weatherSeed) return null
    const hemi = village.hemisphere === 'north' ? Hemisphere.Northern : Hemisphere.Southern
    const gd = getCurrentGameDate()
    const forecast = forecastDay(village.weatherSeed, hemi, gd.year, gd.month, gd.day)
    const currentHourWeather = forecast.hourlyWeather[new Date().getHours()]
    return currentHourWeather === Weather.Rain || currentHourWeather === Weather.HeavyRain
  }
  return null
})

// Time-of-day filter — persisted.
//   'any' — no filter
//   'now' — only critters whose current-month time window includes the
//           current real-world hour
const timeFilter = useLocalStorage<string>('actracker-time-filter', 'any')

/** Does this critter spawn at the given real-world hour, per its current-month
 *  time window for the given hemisphere? Critters with no time data or `NA`
 *  availability are skipped (returned false — no point showing bugs that
 *  aren't active). */
function matchesTimeFilter(item: GameItem, hemi: 'north' | 'south', hour: number): boolean {
  const data = item.data as Record<string, unknown> | null
  if (!data) return true
  const key = hemi === 'north' ? 'north_times' : 'south_times'
  const times = data[key] as Record<number, string> | undefined
  const timeStr = times?.[currentMonth]
  if (!timeStr) return true
  const ranges = parseTimeRange(timeStr)
  if (!ranges) return true
  return isAvailableAtHour(ranges, hour)
}

/** Does this critter spawn in the given weather condition?
 *
 *  Two different encodings in the imported game data:
 *  - Bugs have an explicit `weather` field: "Any weather" / "Any except rain"
 *    / "Rain only".
 *  - Fish encode rain requirements in the `location` string; coelacanth's
 *    location reads "Sea (rainy days)" and it's the only rain-gated fish.
 *  - Everything else (sea creatures, fish without a rain note) matches
 *    regardless of weather. */
function matchesWeatherFilter(item: GameItem, isRaining: boolean): boolean {
  const data = item.data as Record<string, unknown> | null
  if (!data) return true

  const weather = data.weather as string | undefined
  if (weather === 'Rain only') return isRaining
  if (weather === 'Any except rain') return !isRaining

  const location = data.location as string | undefined
  if (location && /rainy/i.test(location)) return isRaining

  return true
}

/** Check if an item is caught in the selected village (for hiding) */
function isCaughtInFilterVillage(itemId: string, category: ItemCategory): boolean {
  if (!hideCollectedVillageId.value) return false
  if (hideCollectedVillageId.value === 'any') {
    // Hide if caught in ANY village
    return villageData.value.some(vd => vd.collectedByCategory.get(category)?.has(itemId))
  }
  const vd = villageData.value.find(v => v.village.id === hideCollectedVillageId.value)
  return vd?.collectedByCategory.get(category)?.has(itemId) ?? false
}

const filteredAvailableByCategory = computed(() => {
  void nowTick.value // re-run every minute so "Now" filter stays fresh
  const map = new Map<ItemCategory, GameItem[]>()
  const rainFilter = effectiveRainFilter.value
  const useTimeFilter = timeFilter.value === 'now'
  const currentHourVal = new Date().getHours()
  for (const item of availableNow.value) {
    const cat = item.category as ItemCategory
    if (hideCollectedVillageId.value && isCaughtInFilterVillage(item.id, cat)) continue
    if (rainFilter !== null && !matchesWeatherFilter(item, rainFilter)) continue
    if (useTimeFilter && !matchesTimeFilter(item, selectedHemisphere.value, currentHourVal)) continue
    if (!map.has(cat)) map.set(cat, [])
    map.get(cat)!.push(item)
  }
  return map
})

// Get time availability for a critter in the current month
function getCritterTime(item: GameItem): string | null {
  const data = item.data as Record<string, unknown> | null
  const key = selectedHemisphere.value === 'north' ? 'north_times' : 'south_times'
  const times = data?.[key] as Record<number, string> | undefined
  return times?.[currentMonth] ?? null
}

// ── Villager birthdays ──
// Villagers are ~400 rows; don't pay that cost on mount. Instead fetch lazily
// the first time the birthdays section is actually going to render (driven by
// layout visibility below).

const allVillagers = ref<GameItem[]>([])
let villagersFetched = false

async function fetchVillagersIfNeeded() {
  if (villagersFetched) return
  villagersFetched = true
  try {
    const list = await itemStore.fetchCategory('villager')
    allVillagers.value = list
  } catch {
    allVillagers.value = []
    villagersFetched = false
  }
}

// Normalize to start of day for date comparisons
const now = new Date()
const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
const todayMonth = todayStart.getMonth() + 1
const todayDay = todayStart.getDate()

interface BirthdayVillager {
  item: GameItem
  month: number
  day: number
  daysUntil: number
}

const birthdayVillagers = computed((): BirthdayVillager[] => {
  const results: BirthdayVillager[] = []

  for (const v of allVillagers.value) {
    const data = v.data as Record<string, unknown> | null
    const month = data?.birthday_month as number | undefined
    const day = data?.birthday_day as number | undefined
    if (!month || !day) continue

    // Calculate days until birthday using midnight-normalized dates
    const thisYear = todayStart.getFullYear()
    let bday = new Date(thisYear, month - 1, day)
    if (bday < todayStart) {
      bday = new Date(thisYear + 1, month - 1, day)
    }
    const diff = Math.round((bday.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24))
    if (diff <= 7) {
      results.push({ item: v, month, day, daysUntil: diff })
    }
  }

  return results.sort((a, b) => a.daysUntil - b.daysUntil)
})

const todayBirthdays = computed(() => birthdayVillagers.value.filter(b => b.daysUntil === 0))
const upcomingBirthdays = computed(() => birthdayVillagers.value.filter(b => b.daysUntil > 0))

function formatBirthdayDate(month: number, day: number): string {
  const date = new Date(2000, month - 1, day)
  return date.toLocaleDateString('default', { month: 'short', day: 'numeric' })
}

// ── Events ──

const activeEvents = computed(() => getActiveEvents(selectedHemisphere.value))
const hasEvents = computed(() =>
  activeEvents.value.current.length > 0 || activeEvents.value.upcoming.length > 0
)

// ── Dashboard layout (user-configurable section order + visibility) ──

const profile = ref<UserProfile | null>(null)
// Local mutable layout. Seeded from the profile on load; persisted back when
// the user exits edit mode. Holds ALL known sections — unavailable ones still
// live in the list so their ordering is remembered for when data appears.
const layout = ref<Array<{ id: string; hidden: boolean }>>(resolveLayout(null))
const editMode = ref(false)

onMounted(async () => {
  try {
    profile.value = await profileApi.get()
    layout.value = resolveLayout(profile.value?.dashboardLayout ?? null)
  } catch {
    // Fall back to the default layout if profile fetch fails.
    layout.value = resolveLayout(null)
  }
})

// Lazy-load villagers the first time the birthdays section is visible in the
// layout. Tracks layout changes so toggling the section on in edit mode
// triggers the fetch.
watch(
  () => layout.value.some((s) => s.id === 'birthdays' && !s.hidden),
  (visible) => { if (visible) fetchVillagersIfNeeded() },
  { immediate: true },
)

/** Is there actually any data to show for this section right now? When false,
 *  the section is hidden in BOTH normal and edit mode (reordering it wouldn't
 *  do anything visible anyway). */
function isAvailable(id: string): boolean {
  switch (id) {
    case 'daily-tasks': return villageData.value.length > 0
    case 'turnips': return villagesWithTurnips.value.length > 0
    case 'weather': return villagesWithWeather.value.length > 0
    case 'birthdays': return birthdayVillagers.value.length > 0
    case 'events': return hasEvents.value
    default: return false
  }
}

/** Should this section render right now? Hidden by user OR no data → no. */
function shouldRender(item: { id: string; hidden: boolean }): boolean {
  if (!isAvailable(item.id)) return false
  if (editMode.value) return true // show everything (including hidden) in edit mode
  return !item.hidden
}

function sectionStyle(id: string): Record<string, string> {
  const def = getSectionDef(id)
  const minWidth = def ? `${def.minWidth}rem` : '20rem'
  return { '--dash-min-width': minWidth }
}

function sectionLabel(id: string): string {
  return getSectionDef(id)?.label ?? id
}

function toggleHidden(id: string) {
  const item = layout.value.find((x) => x.id === id)
  if (item) item.hidden = !item.hidden
}

async function saveLayout() {
  try {
    // Strip `hidden: false` to keep the persisted JSON minimal.
    const items = layout.value.map((x) => (x.hidden ? { id: x.id, hidden: true } : { id: x.id }))
    const updated = await profileApi.update({ dashboardLayout: { items } })
    profile.value = updated
  } catch (err) {
    console.warn('Failed to save dashboard layout', err)
  }
}

async function exitEdit() {
  editMode.value = false
  await saveLayout()
}

// Detail modal
const selectedItem = ref<GameItem | null>(null)
const modalOpen = ref(false)

function openDetail(item: GameItem) {
  selectedItem.value = item
  modalOpen.value = true
}
</script>

<template>
  <div class="dashboard">
    <div class="dashboard-header">
      <h1 class="page-title">Dashboard</h1>
      <div class="dashboard-header-actions">
        <button
          v-if="!editMode"
          class="hemisphere-toggle"
          @click="editMode = true"
          title="Rearrange dashboard sections"
        >
          <Settings2 :size="14" />
          Edit layout
        </button>
        <button
          v-else
          class="hemisphere-toggle edit-done"
          @click="exitEdit"
        >
          <Check :size="14" />
          Done
        </button>
        <button
          class="hemisphere-toggle"
          @click="selectedHemisphere = selectedHemisphere === 'north' ? 'south' : 'north'"
        >
          <Globe :size="14" />
          {{ selectedHemisphere === 'north' ? 'Northern' : 'Southern' }}
        </button>
      </div>
    </div>

    <!-- Configurable section zone: user-ordered, reorderable in edit mode,
         auto-columnized via flex-wrap + per-section min-widths. -->
    <draggable
      v-model="layout"
      item-key="id"
      class="dash-sections"
      :class="{ 'edit-mode': editMode }"
      :disabled="!editMode"
      handle=".dash-drag-handle"
      :animation="160"
      ghost-class="dash-drag-ghost"
    >
      <template #item="{ element }: { element: { id: string; hidden: boolean } }">
        <section
          v-show="shouldRender(element)"
          class="dash-section"
          :class="{ 'is-hidden': element.hidden }"
          :style="sectionStyle(element.id)"
        >
          <div v-if="editMode" class="dash-section-edit-bar">
            <GripVertical :size="14" class="dash-drag-handle" />
            <span class="dash-section-name">{{ sectionLabel(element.id) }}</span>
            <button
              class="dash-section-toggle"
              :title="element.hidden ? 'Show on dashboard' : 'Hide from dashboard'"
              @click="toggleHidden(element.id)"
            >
              <EyeOff v-if="element.hidden" :size="14" />
              <Eye v-else :size="14" />
            </button>
          </div>

          <!-- Daily Checklists -->
          <template v-if="element.id === 'daily-tasks'">
            <h2 class="section-title">Daily Tasks</h2>
            <div class="checklists-list">
              <DailyChecklist
                v-for="vd in villageData"
                :key="vd.village.id"
                :village="vd.village"
              />
            </div>
          </template>

          <!-- Turnips -->
          <template v-else-if="element.id === 'turnips'">
            <h2 class="section-title"><TrendingUp :size="18" /> Turnips</h2>
            <div class="turnips-list">
              <TurnipCard
                v-for="v in villagesWithTurnips"
                :key="v.id"
                :village="v"
                :week="turnipWeeks.get(v.id)!"
              />
            </div>
          </template>

          <!-- Weather -->
          <template v-else-if="element.id === 'weather'">
            <h2 class="section-title">Weather</h2>
            <div class="weather-list">
              <WeatherSummary
                v-for="v in villagesWithWeather"
                :key="v.id"
                :village="v"
              />
            </div>
          </template>

          <!-- Birthdays -->
          <template v-else-if="element.id === 'birthdays'">
            <h2 class="section-title"><Cake :size="18" /> Birthdays</h2>
            <div class="birthday-groups">
              <div v-if="todayBirthdays.length > 0" class="birthday-group">
                <span class="birthday-group-label">Today</span>
                <div class="birthday-list">
                  <div
                    v-for="b in todayBirthdays"
                    :key="b.item.id"
                    class="birthday-card today"
                    @click="openDetail(b.item)"
                  >
                    <img
                      v-if="itemImageUrl(b.item)"
                      :src="itemImageUrl(b.item)!"
                      :alt="b.item.name"
                      class="birthday-avatar"
                      loading="lazy"
                    />
                    <div class="birthday-info">
                      <span class="birthday-name">{{ b.item.name }}</span>
                      <span class="birthday-species">{{ (b.item.data as any)?.species }}</span>
                    </div>
                  </div>
                </div>
              </div>
              <div v-if="upcomingBirthdays.length > 0" class="birthday-group">
                <span class="birthday-group-label">Upcoming</span>
                <div class="birthday-list">
                  <div
                    v-for="b in upcomingBirthdays"
                    :key="b.item.id"
                    class="birthday-card card-hover"
                    @click="openDetail(b.item)"
                  >
                    <img
                      v-if="itemImageUrl(b.item)"
                      :src="itemImageUrl(b.item)!"
                      :alt="b.item.name"
                      class="birthday-avatar"
                      loading="lazy"
                    />
                    <div class="birthday-info">
                      <span class="birthday-name">{{ b.item.name }}</span>
                      <span class="birthday-date">{{ formatBirthdayDate(b.month, b.day) }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </template>

          <!-- Events -->
          <template v-else-if="element.id === 'events'">
            <h2 class="section-title"><Calendar :size="18" /> Events &amp; Seasons</h2>
            <div class="events-grid">
              <div v-if="activeEvents.current.length > 0" class="events-group">
                <span class="events-group-label">Active Now</span>
                <div class="events-list">
                  <div v-for="event in activeEvents.current" :key="event.name" class="event-card active">
                    <span class="event-name">{{ event.displayName }}</span>
                    <span class="event-type">{{ event.type }}</span>
                    <span v-if="event.endDate" class="event-date">
                      Until {{ formatEventDate(event.endDate) }}
                    </span>
                  </div>
                </div>
              </div>
              <div v-if="activeEvents.upcoming.length > 0" class="events-group">
                <span class="events-group-label">Coming Soon</span>
                <div class="events-list">
                  <div v-for="event in activeEvents.upcoming" :key="event.name" class="event-card">
                    <span class="event-name">{{ event.displayName }}</span>
                    <span class="event-type">{{ event.type }}</span>
                    <span v-if="event.startDate" class="event-date">
                      {{ formatEventDate(event.startDate) }}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </template>
        </section>
      </template>
    </draggable>

    <!-- Available Now -->
    <section class="available-now">
      <div class="section-header">
        <h2 class="section-title">Available in {{ monthName }}</h2>
        <div class="section-header-right">
          <span v-if="newlyAvailableCount > 0" class="new-badge">
            <Sparkles :size="14" />
            {{ newlyAvailableCount }} new
          </span>
          <span v-if="leavingSoonCount > 0" class="leaving-badge">
            <LogOut :size="14" />
            {{ leavingSoonCount }} leaving
          </span>
          <select v-model="timeFilter" class="hide-collected-select" title="Filter by time">
            <option value="any">Any time</option>
            <option value="now">Active now</option>
          </select>
          <select v-model="weatherFilter" class="hide-collected-select" title="Filter by weather">
            <option value="any">Any weather</option>
            <option value="rain">When raining</option>
            <option value="clear">When not raining</option>
            <template v-if="villagesWithWeather.length > 0">
              <option disabled>──────────</option>
              <option v-for="v in villagesWithWeather" :key="v.id" :value="`current:${v.id}`">
                Weather: {{ v.name }}
              </option>
            </template>
          </select>
          <select v-if="villageData.length > 0" v-model="hideCollectedVillageId" class="hide-collected-select">
            <option value="">Show all</option>
            <option value="any">Hide caught (any village)</option>
            <option v-for="vd in villageData" :key="vd.village.id" :value="vd.village.id">
              Hide caught in {{ vd.village.name }}
            </option>
          </select>
        </div>
      </div>

      <div
        v-for="[category, items] of filteredAvailableByCategory"
        :key="category"
        class="available-category"
      >
        <h3>{{ CATEGORY_LABELS[category] }}</h3>
        <div class="available-grid">
          <div
            v-for="item in items"
            :key="item.id"
            class="available-card card-hover"
            :class="{
              leaving: leavingSoon.has(item.id),
              'newly-available': newlyAvailable.has(item.id),
            }"
            @click="openDetail(item)"
          >
            <Sparkles v-if="newlyAvailable.has(item.id)" :size="12" class="card-badge new-icon" title="Newly available" />
            <LogOut v-if="leavingSoon.has(item.id)" :size="12" class="card-badge leaving-icon" title="Leaving soon" />
            <img
              v-if="itemImageUrl(item)"
              :src="itemImageUrl(item)!"
              :alt="item.name"
              class="available-card-icon"
              loading="lazy"
            />
            <span class="available-card-name">{{ item.name }}</span>
            <span v-if="getCritterTime(item)" class="available-card-time">
              {{ getCritterTime(item) }}
            </span>
            <!-- Multi-village caught indicators -->
            <div v-if="villageData.length > 0" class="village-dots">
              <span
                v-for="(vs, idx) in villageCaughtStatus(item.id, category)"
                :key="vs.village.id"
                class="village-dot"
                :class="{ caught: vs.caught }"
                :style="{ '--dot-color': villageColor(idx) }"
                :title="`${vs.village.name}: ${vs.caught ? 'Caught' : 'Missing'}`"
              >{{ villageStore.villageInitial(vs.village.id) }}</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Detail modal -->
    <ItemDetailModal
      :item="selectedItem"
      :open="modalOpen"
      @close="modalOpen = false"
    />
  </div>
</template>

<style scoped>
.dashboard-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--space-8);
}

.dashboard-header-actions {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.hemisphere-toggle.edit-done {
  color: var(--accent-primary);
  border-color: var(--accent-primary);
}

/* ── Configurable section zone ─────────────────────────────────────────
   Each section declares its ideal min-width via --dash-min-width; the
   flex-wrap container lets them pack into as many columns as the viewport
   affords. align-items: flex-start keeps each item at its natural height
   so shorter sections don't get stretched to match taller neighbors. */

.dash-sections {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--space-8);
  margin-bottom: 2.5rem;
}

.dash-section {
  flex: 1 1 var(--dash-min-width, 20rem);
  min-width: 0; /* allow shrinking below min-width when the viewport demands it */
  max-width: 100%;
}

.dash-section > h2 {
  font-size: var(--text-2xl);
  font-weight: var(--weight-bold);
  margin: 0 0 var(--space-6);
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.dash-sections.edit-mode .dash-section {
  outline: 2px dashed color-mix(in srgb, var(--accent-primary) 30%, transparent);
  outline-offset: 0.25rem;
  border-radius: 0.5rem;
  padding: var(--space-1);
}

.dash-section.is-hidden {
  opacity: 0.45;
}

.dash-section-edit-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  margin-bottom: var(--space-3);
  background: color-mix(in srgb, var(--accent-primary) 8%, var(--accent-surface));
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
}

.dash-drag-handle {
  cursor: grab;
  color: var(--accent-primary);
}

.dash-section-name {
  flex: 1;
  color: var(--accent-text);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-size: var(--text-xs);
}

.dash-section-toggle {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  background: transparent;
  border: 1.5px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  color: var(--accent-text-muted);
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm);
  cursor: pointer;
  font-family: var(--font-sans);
}

.dash-section-toggle:hover {
  color: var(--accent-primary);
  border-color: var(--accent-primary);
}

.dash-drag-ghost {
  opacity: 0.35;
}

/* Available now */

.available-now {
  margin-bottom: 2.5rem;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-5);
  margin-bottom: var(--space-6);
  flex-wrap: wrap;
}

.section-header h2 {
  /* Override section-title's default bottom margin — the parent
     .section-header already carries mb to the next section. */
  margin: 0;
}

.section-header-right {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.new-badge {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-sm);
}

.leaving-badge {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: #d4863a;
  background: color-mix(in srgb, #d4863a 12%, transparent);
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-sm);
}

.hemisphere-toggle {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  background: var(--accent-surface);
  border: 1.5px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-sm);
  cursor: pointer;
  font-family: var(--font-sans);
  transition: all 0.15s;
}

.hemisphere-toggle:hover {
  color: var(--accent-primary);
  border-color: var(--accent-primary);
}

.available-category {
  margin-bottom: var(--space-7);
}

.available-category h3 {
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-primary);
  margin: 0 0 var(--space-3);
}

.available-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr));
  gap: var(--space-3);
}

.available-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: var(--space-1);
  padding: var(--space-5) var(--space-2) var(--space-3);
  background: var(--accent-surface);
  border-radius: var(--radius-blob-xs);
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
  position: relative;
}


.available-card.leaving {
  background: color-mix(in srgb, #d4863a 6%, var(--accent-surface));
}

.available-card.newly-available {
  background: color-mix(in srgb, var(--accent-primary) 6%, var(--accent-surface));
}

.card-badge {
  position: absolute;
  top: 0.3rem;
  right: 0.3rem;
}

.leaving-icon {
  color: #d4863a;
}

.new-icon {
  color: var(--accent-primary);
}

/* If both leaving and new, show leaving on right, new on left */
.available-card.leaving.newly-available .new-icon {
  right: auto;
  left: 0.3rem;
}

.available-card-icon {
  width: 2.5rem;
  height: 2.5rem;
  object-fit: contain;
}

.available-card-name {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  line-height: 1.2;
  max-width: 100%;
}

.available-card-time {
  font-size: var(--text-2xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
}

.hide-collected-select {
  padding: var(--space-1) var(--space-3);
  border: 1.5px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  border-radius: var(--radius-sm);
  background: var(--accent-surface);
  color: var(--accent-text);
  font-family: var(--font-sans);
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  outline: none;
  cursor: pointer;
}

/* Village caught dots */

.village-dots {
  display: flex;
  gap: 0.15rem;
  margin-left: 0.15rem;
}

.village-dot {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1rem;
  height: 1rem;
  border-radius: var(--radius-full);
  font-size: 0.5rem;
  font-weight: var(--weight-bold);
  border: 1.5px solid var(--dot-color);
  color: var(--dot-color);
  background: transparent;
  opacity: 0.3;
  transition: opacity 0.15s;
}

.village-dot.caught {
  background: var(--dot-color);
  color: white;
  opacity: 1;
}

/* Lists inside dash-sections — section wrapper margin is managed by the
   .dash-sections flex gap. Headings are styled by .dash-section > h2. */

.checklists-list,
.turnips-list,
.weather-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

/* Birthdays */

.birthday-groups {
  display: flex;
  gap: var(--space-9);
  flex-wrap: wrap;
}

.birthday-group-label {
  display: block;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-text-muted);
  margin-bottom: var(--space-3);
}

.birthday-list {
  display: flex;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.birthday-card {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-5);
  background: var(--accent-surface);
  border-radius: var(--radius-blob-subtle);
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
}


.birthday-card.today {
  background: color-mix(in srgb, var(--color-gold-400) 12%, var(--accent-surface));
}

.birthday-card.today:hover {
  background: color-mix(in srgb, var(--color-gold-400) 18%, var(--accent-surface));
}

.birthday-avatar {
  width: 2.25rem;
  height: 2.25rem;
  border-radius: var(--radius-full);
  object-fit: contain;
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
}

.birthday-info {
  display: flex;
  flex-direction: column;
}

.birthday-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
}

.birthday-species {
  font-size: var(--text-2xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
}

.birthday-date {
  font-size: var(--text-2xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
}

/* Events */

.events-grid {
  display: flex;
  gap: var(--space-9);
  flex-wrap: wrap;
}

.events-group-label {
  display: block;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-text-muted);
  margin-bottom: var(--space-3);
}

.events-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.event-card {
  display: flex;
  align-items: center;
  gap: var(--space-5);
  padding: var(--space-2) var(--space-5);
  background: var(--accent-surface);
  border-radius: var(--radius-blob-xs);
}

.event-card.active {
  background: color-mix(in srgb, var(--accent-primary) 8%, var(--accent-surface));
}

.event-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
}

.event-type {
  font-size: var(--text-2xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  opacity: 0.7;
}

.event-date {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-primary);
  margin-left: auto;
}

</style>
