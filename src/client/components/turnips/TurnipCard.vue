<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { Village } from '@shared/types'
import { turnips as turnipsApi, type TurnipWeek } from '@/lib/api'
import { predict, currentSlotIndex, SLOT_LABELS, weekStartISO } from '@shared/turnips/predict'
import { TrendingUp, ChevronRight } from 'lucide-vue-next'

/**
 * Per-village turnip summary card. Used on both the dashboard and the
 * village profile page.
 *
 * Two ways to feed it data:
 *   - Pass `week` in directly. Dashboard does this so the parent can bulk-
 *     fetch and decide whether the wrapping section should render at all.
 *   - Omit `week` and the card fetches its own row. Village page does this.
 *
 * `showVillageName` controls whether the village label is shown — false on
 * the village profile (we're already on that village's page).
 */

const props = withDefaults(
  defineProps<{
    village: Village
    week?: TurnipWeek | null
    showVillageName?: boolean
  }>(),
  { showVillageName: true, week: undefined },
)

const router = useRouter()

// ── Self-fetch when `week` isn't provided ──
const fetchedWeek = ref<TurnipWeek | null>(null)
const loaded = ref(false)
const isControlled = computed(() => props.week !== undefined)

watch(
  () => [props.village.id, isControlled.value] as const,
  async ([villageId, controlled]) => {
    if (controlled) {
      loaded.value = true
      return
    }
    loaded.value = false
    try {
      fetchedWeek.value = await turnipsApi.get(villageId, weekStartISO(new Date()))
    } catch {
      fetchedWeek.value = null
    } finally {
      loaded.value = true
    }
  },
  { immediate: true },
)

const week = computed<TurnipWeek | null>(() =>
  isControlled.value ? props.week ?? null : fetchedWeek.value,
)

// ── Prediction ──
const slot = computed(() => currentSlotIndex(new Date()))
const isSunday = computed(() => new Date().getDay() === 0)

const prediction = computed(() => {
  if (!week.value) return null
  return predict(
    week.value.pattern,
    week.value.previousPattern,
    week.value.buyPrice,
    week.value.sellPrices ?? Array(12).fill(null),
  )
})

const currentPrice = computed<number | null>(() => {
  if (slot.value === null) return null
  return week.value?.sellPrices?.[slot.value] ?? null
})

const recommendation = computed<'sell' | 'hold' | null>(() => {
  if (isSunday.value) return null
  if (currentPrice.value == null) return null
  const best = prediction.value?.bestSlotMax ?? 0
  // Nothing left to wait for → may as well sell.
  if (best === 0) return 'sell'
  return currentPrice.value >= best * 0.95 ? 'sell' : 'hold'
})

const bestRemainingLabel = computed(() => {
  const p = prediction.value
  if (!p || p.bestSlotIndex === null) return null
  return `${SLOT_LABELS[p.bestSlotIndex]}: up to ${p.bestSlotMax}`
})

const hasData = computed(() => {
  if (!loaded.value || !week.value) return false
  if (week.value.buyPrice != null) return true
  return (week.value.sellPrices ?? []).some((s) => s != null)
})

function openPage() {
  router.push(`/v/${props.village.id}/turnips`)
}
</script>

<template>
  <div v-if="hasData" class="turnip-card card-hover" @click="openPage">
    <div class="tc-icon">
      <TrendingUp :size="18" />
    </div>
    <div class="tc-main flex-min">
      <div class="tc-title">
        <span v-if="showVillageName" class="tc-village">{{ village.name }}</span>
        <span v-else class="tc-village">Turnips</span>
        <span v-if="week!.source === 'save'" class="tc-source">from save</span>
      </div>
      <div class="tc-line">
        <template v-if="isSunday">
          <span v-if="week!.buyPrice != null" class="tc-strong">
            Buy at {{ week!.buyPrice }}
          </span>
          <span v-else class="tc-muted">Daisy Mae's price not recorded</span>
        </template>
        <template v-else-if="currentPrice != null">
          <span class="tc-strong">Now: {{ currentPrice }}</span>
          <span v-if="bestRemainingLabel" class="tc-muted">· {{ bestRemainingLabel }}</span>
        </template>
        <template v-else-if="bestRemainingLabel">
          <span class="tc-muted">{{ bestRemainingLabel }}</span>
        </template>
        <template v-else>
          <span class="tc-muted">No prices yet this week</span>
        </template>
      </div>
    </div>
    <!-- Right-side cluster wrapped so there's only ONE flex auto-margin in
         the row. Putting margin-left: auto on both the pill and the chevron
         splits the slack between them and parks the pill mid-row. -->
    <div class="tc-right">
      <span v-if="recommendation" class="tc-pill" :class="recommendation">
        {{ recommendation === 'sell' ? 'Sell' : 'Hold' }}
      </span>
      <ChevronRight :size="16" class="tc-chevron" />
    </div>
  </div>
</template>

<style scoped>
.turnip-card {
  display: flex;
  align-items: center;
  gap: var(--space-5);
  padding: var(--space-5) 0.95rem;
  background: var(--accent-surface);
  border-radius: var(--radius-blob-subtle);
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
}


.tc-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
  color: var(--accent-primary);
  flex-shrink: 0;
}


.tc-title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: 0.1rem;
}

.tc-village {
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  color: var(--accent-text);
}

.tc-source {
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  padding: 0.05rem var(--space-1);
  border-radius: var(--radius-sm);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.tc-line {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.tc-strong {
  color: var(--accent-text);
  font-weight: var(--weight-medium);
}

.tc-muted {
  color: var(--accent-text-muted);
}

.tc-right {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  flex-shrink: 0;
}

.tc-pill {
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-sm);
}

.tc-pill.sell {
  background: color-mix(in srgb, var(--accent-primary) 18%, transparent);
  color: var(--accent-primary);
}

.tc-pill.hold {
  background: color-mix(in srgb, var(--color-gold-400) 18%, transparent);
  color: var(--color-gold-500);
}

.tc-chevron {
  color: var(--accent-text-muted);
}
</style>
