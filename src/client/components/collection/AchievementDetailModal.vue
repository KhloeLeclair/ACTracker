<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Modal } from '@/components/ui/modal'
import { useVillageStore } from '@/stores/village'
import { useCollectionStore } from '@/stores/collection'
import { useVillageCacheStore } from '@/stores/villageCache'
import { collections as collectionsApi } from '@/lib/api'
import type { GameItem, CollectionEntry } from '@shared/types'
import AchievementTierDots from './AchievementTierDots.vue'
import { useItemName } from '@/composables/useItemName'
import { Circle, Check, MapPin, Heart } from 'lucide-vue-next'

interface AchievementTier {
  requirement: string
  reward: string
  modifier: string
  noun: string
}

const props = defineProps<{
  item: GameItem | null
  open: boolean
  contextVillageId?: string
}>()

const emit = defineEmits<{
  close: []
}>()

const villageStore = useVillageStore()
const collectionStore = useCollectionStore()
const villageCache = useVillageCacheStore()

const targetVillageId = computed(() =>
  props.contextVillageId ?? villageStore.villages[0]?.id ?? null
)
const isOwner = computed(() => {
  if (!targetVillageId.value) return false
  return villageStore.villages.some(v => v.id === targetVillageId.value)
})

const targetVillageName = computed(() => {
  if (!targetVillageId.value) return null
  return villageCache.getName(targetVillageId.value)
})

// Ensure village info is resolved when modal opens
watch([() => props.open, targetVillageId], ([open, vId]) => {
  if (open && vId) villageCache.resolve(vId)
}, { immediate: true })
const { formatName } = useItemName()

const data = computed(() => (props.item?.data ?? {}) as Record<string, unknown>)
const numTiers = computed(() => (data.value.num_tiers as number) ?? 0)
const tiers = computed(() => (data.value.tiers as AchievementTier[]) ?? [])
const description = computed(() => data.value.description as string ?? '')
const criteria = computed(() => data.value.criteria as string ?? '')

// Current entry for the target village
const entry = computed(() => {
  if (!props.item || !targetVillageId.value) return undefined
  return collectionStore.getEntry(targetVillageId.value, 'achievement', props.item.id)
})

const isSequential = computed(() => (data.value.sequential as boolean) ?? true)

// For sequential: single tier number (highest completed)
// For non-sequential: array of completed tier indices (1-based)
const currentTier = computed(() => {
  if (!entry.value?.metadata) return 0
  return (entry.value.metadata as any).tier ?? 0
})

const completedTiers = computed((): number[] => {
  if (!entry.value?.metadata) return []
  const ct = (entry.value.metadata as any).completedTiers
  if (Array.isArray(ct)) return ct
  // Fall back to sequential interpretation
  const tier = currentTier.value
  return Array.from({ length: tier }, (_, i) => i + 1)
})

function isTierCompleted(tierIndex: number): boolean {
  if (isSequential.value) return tierIndex <= currentTier.value
  return completedTiers.value.includes(tierIndex)
}

const filledCount = computed(() => {
  if (isSequential.value) return currentTier.value
  return completedTiers.value.length
})

const totalMilesEarned = computed(() => {
  let total = 0
  for (let i = 0; i < tiers.value.length; i++) {
    if (isTierCompleted(i + 1)) {
      total += parseInt(tiers.value[i].reward, 10) || 0
    }
  }
  return total
})

const isWishlisted = computed(() => entry.value?.wishlisted ?? false)

async function toggleTier(tierIndex: number) {
  if (!props.item || !targetVillageId.value) return

  if (isSequential.value) {
    // Sequential: clicking sets tier to this level, or steps back if already there
    const newTier = tierIndex === currentTier.value ? tierIndex - 1 : tierIndex

    if (newTier <= 0 && !isWishlisted.value) {
      if (entry.value) {
        await collectionsApi.remove(targetVillageId.value!, 'achievement', props.item.id)
        collectionStore.removeEntry(targetVillageId.value!, 'achievement', props.item.id)
      }
      return
    }

    const isCompleted = newTier >= numTiers.value
    const updated = await collectionsApi.set(targetVillageId.value!, {
      category: 'achievement',
      itemId: props.item.id,
      status: isCompleted ? 'completed' : (newTier > 0 ? 'in_progress' : null as any),
      wishlisted: isWishlisted.value,
      metadata: { tier: newTier },
    })
    collectionStore.upsertEntry(updated)
  } else {
    // Non-sequential: toggle individual tier
    let newCompleted = [...completedTiers.value]
    if (newCompleted.includes(tierIndex)) {
      newCompleted = newCompleted.filter(t => t !== tierIndex)
    } else {
      newCompleted.push(tierIndex)
      newCompleted.sort((a, b) => a - b)
    }

    if (newCompleted.length === 0 && !isWishlisted.value) {
      if (entry.value) {
        await collectionsApi.remove(targetVillageId.value!, 'achievement', props.item.id)
        collectionStore.removeEntry(targetVillageId.value!, 'achievement', props.item.id)
      }
      return
    }

    const isCompleted = newCompleted.length >= numTiers.value
    const updated = await collectionsApi.set(targetVillageId.value!, {
      category: 'achievement',
      itemId: props.item.id,
      status: isCompleted ? 'completed' : (newCompleted.length > 0 ? 'in_progress' : null as any),
      wishlisted: isWishlisted.value,
      metadata: { tier: newCompleted.length, completedTiers: newCompleted },
    })
    collectionStore.upsertEntry(updated)
  }
}

async function toggleWishlist() {
  if (!props.item || !targetVillageId.value) return

  const newWishlisted = !isWishlisted.value

  if (entry.value) {
    if (!newWishlisted && filledCount.value <= 0) {
      await collectionsApi.remove(targetVillageId.value!, 'achievement', props.item.id)
      collectionStore.removeEntry('achievement', props.item.id)
    } else {
      const updated = await collectionsApi.set(targetVillageId.value!, {
        category: 'achievement',
        itemId: props.item.id,
        status: entry.value.status as any,
        wishlisted: newWishlisted,
        metadata: entry.value.metadata as any,
      })
      collectionStore.upsertEntry(updated)
    }
  } else {
    const created = await collectionsApi.set(targetVillageId.value!, {
      category: 'achievement',
      itemId: props.item.id,
      status: null as any,
      wishlisted: true,
    })
    collectionStore.upsertEntry(created)
  }
}
</script>

<template>
  <Modal :open="open" @close="emit('close')">
    <div v-if="item" class="achievement-detail">
      <!-- Header -->
      <div class="ach-header">
        <h2>{{ formatName(item.name) }}</h2>
        <div class="ach-header-meta">
          <span class="ach-category-badge">Nook Miles</span>
          <button
            v-if="isOwner"
            class="ach-wishlist-btn"
            :class="{ active: isWishlisted }"
            @click="toggleWishlist"
            title="Wishlist"
          >
            <Heart :size="14" />
            Wishlist
          </button>
        </div>
      </div>

      <!-- Description -->
      <p v-if="description" class="ach-description">{{ description }}</p>
      <p v-if="criteria" class="ach-criteria">{{ criteria }}</p>

      <!-- Village + progress overview -->
      <div v-if="targetVillageId" class="ach-progress-header">
        <span class="ach-village-name">
          <MapPin :size="12" />
          {{ targetVillageName }}
        </span>
        <AchievementTierDots
          :num-tiers="numTiers"
          :current-tier="currentTier"
          :completed-tiers="isSequential ? undefined : completedTiers"
        />
        <span v-if="totalMilesEarned > 0" class="ach-miles-earned">
          {{ totalMilesEarned.toLocaleString() }} miles earned
        </span>
      </div>

      <!-- Tier list -->
      <div class="tier-list">
        <component
          :is="isOwner ? 'button' : 'div'"
          v-for="(tier, idx) in tiers"
          :key="idx"
          class="tier-row"
          :class="{
            completed: isTierCompleted(idx + 1),
            next: isSequential ? idx === currentTier : !isTierCompleted(idx + 1),
            locked: isSequential && idx > currentTier,
            readonly: !isOwner,
          }"
          @click="isOwner && toggleTier(idx + 1)"
        >
          <div class="tier-check">
            <Check v-if="isTierCompleted(idx + 1)" :size="14" />
            <Circle v-else :size="14" />
          </div>
          <div class="tier-info">
            <div class="tier-title-pills">
              <span class="tier-modifier">{{ tier.modifier }}</span>
              <span class="tier-noun">{{ tier.noun }}</span>
            </div>
            <span class="tier-requirement text-meta">
              {{ tier.requirement }}x required
            </span>
          </div>
          <span class="tier-reward">
            {{ parseInt(tier.reward, 10).toLocaleString() }}
            <span class="tier-reward-label">miles</span>
          </span>
        </component>
      </div>
    </div>
  </Modal>
</template>

<style scoped>
.achievement-detail {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.ach-header h2 {
  font-size: var(--text-2xl);
  font-weight: var(--weight-heavy);
  margin: 0 0 var(--space-2);
  padding-right: var(--space-9); /* space for modal close button */
}

.ach-header-meta {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.ach-category-badge {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--color-gold-500);
  background: color-mix(in srgb, var(--color-gold-400) 15%, transparent);
  padding: 0.15rem var(--space-2);
  border-radius: var(--radius-sm);
}

.ach-wishlist-btn {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3);
  border: 2px solid color-mix(in srgb, var(--color-rose-400) 25%, transparent);
  background: none;
  color: var(--accent-text-muted);
  font-family: var(--font-sans);
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  border-radius: var(--radius-blob-xs);
  cursor: pointer;
  transition: all 0.15s;
}

.ach-wishlist-btn:hover {
  border-color: var(--color-rose-400);
  color: var(--color-rose-400);
}

.ach-wishlist-btn.active {
  background: var(--color-rose-400);
  border-color: var(--color-rose-400);
  color: white;
}

.ach-wishlist-btn.active :deep(svg) {
  fill: currentColor;
}

.ach-description {
  font-size: var(--text-base);
  color: var(--accent-text);
  line-height: 1.5;
  margin: 0;
}

.ach-criteria {
  font-size: var(--text-sm);
  color: var(--accent-text-muted);
  font-weight: var(--weight-normal);
  font-style: italic;
  margin: 0;
}

/* Progress header */

.ach-progress-header {
  display: flex;
  align-items: center;
  gap: var(--space-5);
}

.ach-village-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.ach-miles-earned {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--color-gold-500);
  margin-left: auto;
}

/* Tier list */

.tier-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.tier-row {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-3) var(--space-4);
  border: none;
  background: color-mix(in srgb, var(--accent-text-muted) 5%, transparent);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.15s;
  text-align: left;
  font-family: var(--font-sans);
  width: 100%;
}

.tier-row:not(.readonly):hover {
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
}

.tier-row.readonly {
  cursor: default;
}

.tier-row.completed {
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
}

.tier-row.current {
  background: color-mix(in srgb, var(--color-gold-400) 10%, transparent);
  outline: 2px solid color-mix(in srgb, var(--color-gold-400) 30%, transparent);
  outline-offset: -1px;
}

.tier-row.locked {
  opacity: 0.5;
}

.tier-check {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}

.tier-row.completed .tier-check {
  color: var(--accent-primary);
}

.tier-row.current .tier-check {
  color: var(--color-gold-500);
}

.tier-row.locked .tier-check {
  color: var(--accent-text-muted);
}

.tier-info {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.tier-title-pills {
  display: flex;
  align-items: center;
}

.tier-modifier {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  padding: 0.15rem var(--space-2);
  border-radius: 0.4rem 0 0 0.4rem;
}

.tier-noun {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
  background: color-mix(in srgb, var(--accent-primary) 6%, transparent);
  padding: 0.15rem var(--space-2);
  border-radius: 0 0.4rem 0.4rem 0;
}

.tier-row.completed .tier-modifier {
  background: color-mix(in srgb, var(--accent-primary) 20%, transparent);
}

.tier-row.completed .tier-noun {
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
}


.tier-reward {
  font-size: var(--text-md);
  font-weight: var(--weight-bold);
  color: var(--color-gold-500);
  flex-shrink: 0;
  text-align: right;
}

.tier-reward-label {
  font-size: var(--text-2xs);
  font-weight: var(--weight-normal);
  display: block;
  color: var(--accent-text-muted);
}
</style>
