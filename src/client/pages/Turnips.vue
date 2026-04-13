<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, shallowRef } from 'vue'
import { useRoute, RouterLink, onBeforeRouteLeave } from 'vue-router'
import { useVillageStore } from '@/stores/village'
import { turnips as turnipsApi, type TurnipWeek } from '@/lib/api'
import { predict, SLOT_LABELS, weekStartISO, currentSlotIndex, type WeekPrediction } from '@shared/turnips/predict'
import { PATTERN_NAMES, type PatternIndex } from '@shared/turnips/patterns'
import { ChevronLeft, ChevronRight, FileCheck, Pencil, TrendingUp } from 'lucide-vue-next'
import { usePageTitle } from '@/composables/usePageTitle'

const route = useRoute()
const villageStore = useVillageStore()

const selectedVillageId = computed(() => route.params.villageId as string)
const village = computed(() =>
  villageStore.villages.find((v) => v.id === selectedVillageId.value) ?? null,
)

usePageTitle(() => (village.value ? `${village.value.name}'s Stalk Market` : 'Turnips'))

const selectedWeekStart = ref<string>(weekStartISO(new Date()))
const weekRow = ref<TurnipWeek | null>(null)
const loading = ref(false)
const saving = ref(false)
const dirty = ref(false)

// Local editable copy
const buyPriceInput = ref<string>('')
const slotInputs = ref<string[]>(Array(12).fill(''))

// Ensure villages are loaded so the title can resolve even on direct navigation.
onMounted(async () => {
  if (!villageStore.loaded) await villageStore.fetchVillages()
})

// ── Load week row whenever village or week changes ──
watch(
  [selectedVillageId, selectedWeekStart],
  async ([vid, ws]) => {
    if (!vid || !ws) {
      weekRow.value = null
      return
    }
    loading.value = true
    try {
      weekRow.value = await turnipsApi.get(vid, ws)
    } catch {
      weekRow.value = null
    } finally {
      loading.value = false
      syncInputsFromRow()
    }
  },
  { immediate: true },
)

function syncInputsFromRow() {
  buyPriceInput.value = weekRow.value?.buyPrice != null ? String(weekRow.value.buyPrice) : ''
  const sp = weekRow.value?.sellPrices
  for (let i = 0; i < 12; i++) {
    const v = sp?.[i]
    slotInputs.value[i] = v != null ? String(v) : ''
  }
  dirty.value = false
}

function markDirty() {
  dirty.value = true
}

/** Parse a YYYY-MM-DD string as a local-time Date. Using `new Date(str)` would
 *  parse it as UTC midnight, which in any timezone west of UTC reads back as
 *  the previous day in local time — and breaks week math. */
function parseLocalISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y!, (m ?? 1) - 1, d ?? 1)
}

// ── Week navigation ──
function shiftWeek(deltaDays: number) {
  const d = parseLocalISO(selectedWeekStart.value)
  d.setDate(d.getDate() + deltaDays)
  selectedWeekStart.value = weekStartISO(d)
}

const isCurrentWeek = computed(() => selectedWeekStart.value === weekStartISO(new Date()))

const weekLabel = computed(() => {
  const d = parseLocalISO(selectedWeekStart.value)
  const end = new Date(d)
  end.setDate(end.getDate() + 6)
  const fmt = (x: Date) => x.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return `${fmt(d)} – ${fmt(end)}`
})

// ── Parsed inputs ──
const parsedBuy = computed<number | null>(() => {
  const n = parseInt(buyPriceInput.value, 10)
  return isFinite(n) && n > 0 ? n : null
})

const parsedSlots = computed<(number | null)[]>(() =>
  slotInputs.value.map((s) => {
    const n = parseInt(s, 10)
    return isFinite(n) && n > 0 ? n : null
  }),
)

// ── Prediction ──
// Computed in a debounced watcher rather than a `computed`, because the
// enumeration can take 50–100ms when the buy price is unknown (the predictor
// loops buyPrice 90..110 and runs the full phase enumeration for each), and
// recomputing on every keystroke locks the UI thread. 200ms is short enough
// that the result feels live and long enough that typing a 3-digit price
// fires the predictor once instead of three times.
const EMPTY_PREDICTION: WeekPrediction = {
  slots: Array.from({ length: 12 }, () => ({ min: 0, max: 0, actual: null })),
  patternWeights: { 0: 0, 1: 0, 2: 0, 3: 0 },
  bestSlotIndex: null,
  bestSlotMax: 0,
  weekMax: 0,
  weekGuaranteedMin: 0,
  possibilities: [],
}

const prediction = shallowRef<WeekPrediction>(EMPTY_PREDICTION)

let predictTimer: ReturnType<typeof setTimeout> | null = null
function schedulePrediction() {
  if (predictTimer !== null) clearTimeout(predictTimer)
  predictTimer = setTimeout(() => {
    predictTimer = null
    // Skip the brutally expensive no-buy-price branch unless the user has
    // entered enough sell prices to make the result useful — a single slot
    // against an unknown base produces a near-uniform distribution and burns
    // the most CPU. Require either a buy price or at least 3 sell slots.
    const slots = parsedSlots.value
    const slotCount = slots.filter((v) => v !== null).length
    if (parsedBuy.value === null && slotCount < 3) {
      prediction.value = EMPTY_PREDICTION
      return
    }
    prediction.value = predict(
      weekRow.value?.pattern ?? null,
      weekRow.value?.previousPattern ?? null,
      parsedBuy.value,
      slots,
    )
  }, 200)
}

watch([parsedBuy, parsedSlots, () => weekRow.value?.pattern, () => weekRow.value?.previousPattern], schedulePrediction, {
  immediate: true,
})

const nowSlot = computed(() => currentSlotIndex(new Date()))
const isThisWeek = computed(() => selectedWeekStart.value === weekStartISO(new Date()))

const knownPattern = computed(() => weekRow.value?.pattern ?? null)

const recommendation = computed(() => {
  // Only meaningful for the current week
  if (!isThisWeek.value) return null
  const slot = nowSlot.value
  if (slot === null) return { kind: 'sunday' as const }
  const cur = parsedSlots.value[slot]
  if (cur == null) return { kind: 'no-current' as const }
  const best = prediction.value.bestSlotMax
  if (best === 0) return null
  // Sell now if current is at least 95% of the best remaining max
  if (cur >= best * 0.95) return { kind: 'sell' as const, current: cur, best }
  return { kind: 'hold' as const, current: cur, best, bestSlot: prediction.value.bestSlotIndex }
})

// ── Autosave ──
// Debounced autosave: after inputs go quiet for 800ms, push the current state
// to the server. Also flushed on route change and tab close so the user never
// has to think about whether their typing persisted.
const AUTOSAVE_DELAY = 800
let saveTimer: ReturnType<typeof setTimeout> | null = null

async function flushSave() {
  if (!dirty.value || !selectedVillageId.value) return
  if (saveTimer !== null) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  saving.value = true
  try {
    weekRow.value = await turnipsApi.upsert(selectedVillageId.value, {
      weekStart: selectedWeekStart.value,
      buyPrice: parsedBuy.value,
      sellPrices: parsedSlots.value,
    })
    syncInputsFromRow()
  } finally {
    saving.value = false
  }
}

function scheduleAutosave() {
  if (!dirty.value) return
  if (saveTimer !== null) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    void flushSave()
  }, AUTOSAVE_DELAY)
}

// Trigger autosave on any input change. Debounced inside scheduleAutosave.
watch([parsedBuy, parsedSlots], () => scheduleAutosave(), { deep: true })

// Flush pending save before the user navigates away.
onBeforeRouteLeave(async () => {
  if (saveTimer !== null) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  await flushSave()
})

// On tab close: best-effort sync flush. We can't await an async upsert here,
// but kicking off the fetch is better than nothing and usually completes.
function beforeUnload() {
  if (dirty.value) void flushSave()
}

onMounted(() => window.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', beforeUnload)
  if (saveTimer !== null) clearTimeout(saveTimer)
})

async function resetWeek() {
  if (!selectedVillageId.value || !weekRow.value) return
  if (!confirm(`Reset all turnip data for the week of ${weekLabel.value}?`)) return
  if (saveTimer !== null) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  saving.value = true
  try {
    await turnipsApi.remove(selectedVillageId.value, selectedWeekStart.value)
    weekRow.value = null
    syncInputsFromRow()
  } finally {
    saving.value = false
  }
}

// Group slots by day for the grid: [day label, [slotIdxAM, slotIdxPM]]
const days = [
  { label: 'Mon', slots: [0, 1] },
  { label: 'Tue', slots: [2, 3] },
  { label: 'Wed', slots: [4, 5] },
  { label: 'Thu', slots: [6, 7] },
  { label: 'Fri', slots: [8, 9] },
  { label: 'Sat', slots: [10, 11] },
] as const

function slotPredictionLabel(i: number): string {
  const s = prediction.value.slots[i]
  if (!s) return ''
  if (s.actual !== null) return ''
  if (s.min === s.max) return String(s.min)
  return `${s.min}–${s.max}`
}

function patternBadgeLabel(p: PatternIndex | null): string {
  return p === null ? 'Unknown' : PATTERN_NAMES[p]
}

// Top-3 most-likely patterns when current pattern is unknown
const patternConfidence = computed(() => {
  const w = prediction.value.patternWeights
  return ([0, 1, 2, 3] as PatternIndex[])
    .map((p) => ({ p, weight: w[p] }))
    .filter((x) => x.weight > 0.001)
    .sort((a, b) => b.weight - a.weight)
})
</script>

<template>
  <div class="turnips-page">
    <header class="page-header">
      <div>
        <h1>
          <TrendingUp :size="22" />
          <template v-if="village">
            <RouterLink :to="`/v/${village.id}`" class="village-link">{{ village.name }}</RouterLink>'s Stalk Market
          </template>
          <template v-else>Turnips</template>
        </h1>
        <p class="subtitle">Track Daisy Mae's prices and predict the best time to sell.</p>
      </div>
    </header>

    <div v-if="!village" class="empty">
      Village not found.
    </div>

    <template v-else>
      <!-- Week picker -->
      <div class="week-bar">
        <button class="week-nav" @click="shiftWeek(-7)" aria-label="Previous week">
          <ChevronLeft :size="16" />
        </button>
        <div class="week-label">
          {{ weekLabel }}
          <span v-if="isCurrentWeek" class="this-week-badge">This week</span>
        </div>
        <!-- Always rendered (visibility, not v-if) so showing/hiding it doesn't
             shift the Next button to its right. -->
        <button
          class="week-jump"
          :style="{ visibility: isCurrentWeek ? 'hidden' : 'visible' }"
          @click="selectedWeekStart = weekStartISO(new Date())"
        >
          Today
        </button>
        <button class="week-nav" @click="shiftWeek(7)" aria-label="Next week">
          <ChevronRight :size="16" />
        </button>
      </div>

      <!-- Source + pattern badges -->
      <div v-if="weekRow" class="meta-bar">
        <span class="source-badge" :class="weekRow.source">
          <FileCheck v-if="weekRow.source === 'save'" :size="12" />
          <Pencil v-else :size="12" />
          {{ weekRow.source === 'save' ? 'From save file' : 'Manual entry' }}
        </span>
        <span v-if="knownPattern !== null" class="pattern-badge" :data-pattern="knownPattern">
          {{ patternBadgeLabel(knownPattern) }}
        </span>
      </div>

      <!-- Recommendation — always rendered for stable layout. The inner span
           keeps the content as a single inline flow so flex alignment on the
           wrapper doesn't collapse whitespace between <strong> and text. -->
      <div class="reco" :class="recommendation?.kind ?? 'idle'">
        <span v-if="!isThisWeek" class="reco-muted">
          Recommendations only show for the current week.
        </span>
        <span v-else-if="!recommendation" class="reco-muted">
          Enter prices to get a sell-or-hold recommendation.
        </span>
        <span v-else-if="recommendation.kind === 'sunday'">
          It's Sunday — Daisy Mae is here. Buy turnips, but don't sell (Nooklings are closed).
        </span>
        <span v-else-if="recommendation.kind === 'no-current'" class="reco-muted">
          Enter the current slot's price to get a sell-or-hold recommendation.
        </span>
        <span v-else-if="recommendation.kind === 'sell'">
          <strong>Sell now.</strong> Current price ({{ recommendation.current }}) is at the top of what's still possible this week ({{ recommendation.best }}).
        </span>
        <span v-else-if="recommendation.kind === 'hold'">
          <strong>Hold.</strong> Current price is {{ recommendation.current }}, but {{ SLOT_LABELS[recommendation.bestSlot ?? 0] }} could still hit {{ recommendation.best }}.
        </span>
      </div>

      <!-- Price grid -->
      <div class="grid-card">
        <div class="buy-row">
          <label>
            <span class="label">Daisy Mae (Sun AM)</span>
            <input
              type="number"
              inputmode="numeric"
              min="0"
              max="999"
              placeholder="—"
              :value="buyPriceInput"
              @input="(e) => { buyPriceInput = (e.target as HTMLInputElement).value; markDirty() }"
            />
          </label>
          <div class="buy-row-right">
            <span class="save-status" :class="{ active: saving || dirty }">
              <template v-if="saving">Saving…</template>
              <template v-else-if="dirty">Unsaved changes</template>
              <template v-else-if="weekRow">Saved</template>
            </span>
            <button v-if="weekRow" class="btn-reset" @click="resetWeek">Reset</button>
          </div>
        </div>

        <div class="day-grid">
          <div v-for="day in days" :key="day.label" class="day-col">
            <div class="day-label">{{ day.label }}</div>
            <div
              v-for="(slotIdx, i) in day.slots"
              :key="slotIdx"
              class="slot-cell"
              :class="{
                'is-now': isThisWeek && nowSlot === slotIdx,
                'is-best': prediction.bestSlotIndex === slotIdx,
                'is-known': parsedSlots[slotIdx] !== null,
              }"
            >
              <span class="ampm">{{ i === 0 ? 'AM' : 'PM' }}</span>
              <input
                type="number"
                inputmode="numeric"
                min="0"
                max="999"
                placeholder="—"
                :value="slotInputs[slotIdx]"
                @input="(e) => { slotInputs[slotIdx] = (e.target as HTMLInputElement).value; markDirty() }"
              />
              <span class="prediction-label">{{ slotPredictionLabel(slotIdx) }}</span>
            </div>
          </div>
        </div>

      </div>

      <!-- Pattern confidence (only when current pattern unknown) -->
      <div v-if="knownPattern === null && patternConfidence.length > 0" class="confidence-card">
        <h3>Pattern likelihood</h3>
        <p class="hint">
          Based on previous-week pattern{{ weekRow?.previousPattern != null ? '' : ' (using steady-state prior)' }}
          and any prices entered.
        </p>
        <div class="confidence-bars">
          <div v-for="entry in patternConfidence" :key="entry.p" class="confidence-row">
            <span class="conf-label" :data-pattern="entry.p">{{ PATTERN_NAMES[entry.p] }}</span>
            <div class="conf-bar">
              <div class="conf-fill" :data-pattern="entry.p" :style="{ width: `${(entry.weight * 100).toFixed(1)}%` }" />
            </div>
            <span class="conf-pct">{{ (entry.weight * 100).toFixed(0) }}%</span>
          </div>
        </div>
      </div>

      <div class="summary-card">
        <div>
          <div class="sum-label">Best possible this week</div>
          <div class="sum-value">{{ prediction.weekMax || '—' }}</div>
        </div>
        <div>
          <div class="sum-label">Guaranteed by waiting</div>
          <div class="sum-value">{{ prediction.weekGuaranteedMin || '—' }}</div>
        </div>
        <div>
          <div class="sum-label">Phase combos</div>
          <div class="sum-value">{{ prediction.possibilities.length }}</div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.turnips-page {
  max-width: 60rem;
  margin: 0 auto;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
  flex-wrap: wrap;
}

.page-header h1 {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 2rem;
  font-weight: 900;
  margin: 0;
}

.village-link {
  color: var(--accent-primary);
  text-decoration: none;
  transition: filter 0.15s;
}

.village-link:hover {
  filter: brightness(1.15);
  text-decoration: underline;
}

.subtitle {
  color: var(--accent-text-muted);
  margin: 0.25rem 0 0;
}

.empty {
  padding: 2rem;
  text-align: center;
  color: var(--accent-text-muted);
  background: var(--accent-surface);
  border-radius: 1rem;
}

/* Week picker */
.week-bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}

.week-nav {
  background: var(--accent-surface);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 15%, transparent);
  color: var(--accent-text);
  border-radius: var(--radius-md);
  padding: 0.4rem 0.5rem;
  cursor: pointer;
  display: flex;
  align-items: center;
}

.week-nav:hover {
  border-color: var(--accent-primary);
}

.week-label {
  flex: 1;
  font-weight: 800;
  font-size: 1rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.this-week-badge {
  font-size: 0.65rem;
  font-weight: 700;
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  padding: 0.1rem 0.4rem;
  border-radius: var(--radius-sm);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.week-jump {
  background: transparent;
  border: none;
  color: var(--accent-primary);
  font-weight: 700;
  font-size: 0.8rem;
  cursor: pointer;
}

/* Meta + recommendation */
.meta-bar {
  display: flex;
  gap: 0.4rem;
  margin-bottom: 0.75rem;
  flex-wrap: wrap;
}

.source-badge,
.pattern-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.7rem;
  font-weight: 700;
  padding: 0.2rem 0.5rem;
  border-radius: var(--radius-sm);
  background: var(--accent-surface);
  color: var(--accent-text-muted);
}

.source-badge.save {
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 10%, var(--accent-surface));
}

.pattern-badge[data-pattern="0"] { color: var(--color-gold-500); }
.pattern-badge[data-pattern="1"] { color: var(--color-rose-500); }
.pattern-badge[data-pattern="2"] { color: var(--accent-text-muted); }
.pattern-badge[data-pattern="3"] { color: var(--accent-primary); }

.reco {
  padding: 0.75rem 1rem;
  border-radius: 0.7rem 0.9rem 0.8rem 1rem / 0.9rem 0.7rem 1rem 0.8rem;
  margin-bottom: 0.75rem;
  font-size: 0.9rem;
  background: var(--accent-surface);
  color: var(--accent-text);
  /* Reserve space so the div doesn't collapse when the predictor briefly
     produces no possibilities mid-typing — keeps the price grid still. */
  min-height: 2.75rem;
  display: flex;
  align-items: center;
}

.reco-muted {
  color: var(--accent-text-muted);
  font-size: 0.85rem;
}

.reco.sell {
  background: color-mix(in srgb, var(--accent-primary) 12%, var(--accent-surface));
  border-left: 3px solid var(--accent-primary);
}

.reco.hold {
  background: color-mix(in srgb, var(--color-gold-400) 8%, var(--accent-surface));
  border-left: 3px solid var(--color-gold-500);
}

.reco strong {
  color: var(--accent-primary);
}

/* Grid card */
.grid-card {
  background: var(--accent-surface);
  border-radius: 1rem 1.2rem 1.1rem 1.3rem / 1.2rem 1rem 1.3rem 1.1rem;
  padding: 1.25rem;
  margin-bottom: 1rem;
}

.buy-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 1rem;
  padding-bottom: 1rem;
  border-bottom: 1px dashed color-mix(in srgb, var(--accent-primary) 15%, transparent);
}

.buy-row label {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.buy-row-right {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-left: auto;
}

.save-status {
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-text-muted);
  transition: color 0.15s;
}

.save-status.active {
  color: var(--accent-primary);
}

.btn-reset {
  background: transparent;
  color: var(--accent-text-muted);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  padding: 0.35rem 0.75rem;
  border-radius: var(--radius-md);
  font-family: var(--font-sans);
  font-weight: 700;
  font-size: 0.75rem;
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s;
}

.btn-reset:hover {
  color: var(--color-rose-500);
  border-color: color-mix(in srgb, var(--color-rose-500) 30%, transparent);
}

.buy-row .label {
  font-weight: 700;
  font-size: 0.9rem;
  color: var(--accent-text);
}

.buy-row input {
  width: 5rem;
  padding: 0.4rem 0.5rem;
  font-family: var(--font-sans);
  font-size: 0.95rem;
  font-weight: 700;
  text-align: center;
  background: var(--accent-bg);
  color: var(--accent-text);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  border-radius: var(--radius-md);
}

.day-grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 0.5rem;
}

.day-col {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.day-label {
  text-align: center;
  font-size: 0.75rem;
  font-weight: 800;
  color: var(--accent-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.slot-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  padding: 0.4rem 0.3rem;
  background: var(--accent-bg);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 10%, transparent);
  border-radius: var(--radius-md);
  position: relative;
}

.slot-cell.is-known {
  border-color: color-mix(in srgb, var(--accent-primary) 35%, transparent);
}

.slot-cell.is-now {
  border-color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 6%, var(--accent-bg));
}

.slot-cell.is-best:not(.is-known)::after {
  content: '★';
  position: absolute;
  top: -0.3rem;
  right: -0.2rem;
  font-size: 0.85rem;
  color: var(--color-gold-500);
}

.ampm {
  font-size: 0.65rem;
  font-weight: 700;
  color: var(--accent-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.slot-cell input {
  width: 100%;
  padding: 0.25rem;
  font-family: var(--font-sans);
  font-size: 0.85rem;
  font-weight: 700;
  text-align: center;
  background: transparent;
  color: var(--accent-text);
  border: none;
  outline: none;
}

.slot-cell input::-webkit-outer-spin-button,
.slot-cell input::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.prediction-label {
  font-size: 0.65rem;
  font-weight: 600;
  color: var(--accent-text-muted);
  min-height: 0.85rem;
}

/* Confidence card */
.confidence-card {
  background: var(--accent-surface);
  padding: 1rem 1.25rem;
  border-radius: 1rem 1.2rem 1.1rem 1.3rem / 1.2rem 1rem 1.3rem 1.1rem;
  margin-bottom: 1rem;
}

.confidence-card h3 {
  margin: 0 0 0.25rem;
  font-size: 0.95rem;
  font-weight: 800;
}

.confidence-card .hint {
  margin: 0 0 0.75rem;
  font-size: 0.75rem;
  color: var(--accent-text-muted);
}

.confidence-bars {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.confidence-row {
  display: grid;
  grid-template-columns: 7rem 1fr 3rem;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.8rem;
  font-weight: 700;
}

.conf-label[data-pattern="0"] { color: var(--color-gold-500); }
.conf-label[data-pattern="1"] { color: var(--color-rose-500); }
.conf-label[data-pattern="2"] { color: var(--accent-text-muted); }
.conf-label[data-pattern="3"] { color: var(--accent-primary); }

.conf-bar {
  height: 0.5rem;
  background: var(--accent-bg);
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.conf-fill {
  height: 100%;
  border-radius: var(--radius-sm);
  transition: width 0.3s;
}

.conf-fill[data-pattern="0"] { background: var(--color-gold-500); }
.conf-fill[data-pattern="1"] { background: var(--color-rose-500); }
.conf-fill[data-pattern="2"] { background: var(--accent-text-muted); }
.conf-fill[data-pattern="3"] { background: var(--accent-primary); }

.conf-pct {
  text-align: right;
  color: var(--accent-text-muted);
}

/* Summary card */
.summary-card {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.75rem;
  background: var(--accent-surface);
  padding: 1rem 1.25rem;
  border-radius: 1rem 1.2rem 1.1rem 1.3rem / 1.2rem 1rem 1.3rem 1.1rem;
}

.sum-label {
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-text-muted);
}

.sum-value {
  font-size: 1.4rem;
  font-weight: 900;
  color: var(--accent-primary);
}

@media (max-width: 640px) {
  .day-grid {
    grid-template-columns: repeat(3, 1fr);
  }
  .summary-card {
    grid-template-columns: 1fr;
  }
}
</style>
