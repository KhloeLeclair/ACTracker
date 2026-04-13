<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useVillageStore } from '@/stores/village'
import { useItemStore } from '@/stores/items'
import { useCollectionStore } from '@/stores/collection'
import { CATEGORY_GROUPS } from '@shared/constants'
import type { Hemisphere, NativeFruit, Village, ItemCategory } from '@shared/types'
import { MapPin, Plus } from 'lucide-vue-next'
import PatternFlag from '@/components/ui/PatternFlag.vue'
import VillageForm from '@/components/forms/VillageForm.vue'

const store = useVillageStore()
const itemStore = useItemStore()
const collectionStore = useCollectionStore()

// ── Collection progress data (backed by shared store) ──

interface VillageCollectionData {
  village: Village
  collectedByCategory: Map<string, Set<string>>
}

async function loadAll() {
  if (!store.villages.length) return
  await Promise.all([
    itemStore.fetchCategorySummary(),
    collectionStore.fetchForVillages(store.villages.map(v => v.id)),
  ])
}

watch(() => store.loaded, (loaded) => {
  if (loaded) loadAll()
}, { immediate: true })

const villageData = computed<VillageCollectionData[]>(() =>
  store.villages.map(village => ({
    village,
    collectedByCategory: collectionStore.collectedByCategory(village.id),
  })),
)

function totalCount(category: ItemCategory): number {
  return itemStore.getCategoryCount(category)
}

function groupProgress(vd: VillageCollectionData, categories: ItemCategory[]): { collected: number; total: number } {
  let collected = 0
  let total = 0
  for (const cat of categories) {
    collected += vd.collectedByCategory.get(cat)?.size ?? 0
    total += totalCount(cat)
  }
  return { collected, total }
}

function overallProgress(vd: VillageCollectionData): { collected: number; total: number } {
  let collected = 0
  let total = 0
  for (const group of CATEGORY_GROUPS) {
    const p = groupProgress(vd, group.categories)
    collected += p.collected
    total += p.total
  }
  return { collected, total }
}

function percentage(collected: number, total: number): number {
  if (total === 0) return 0
  return Math.round((collected / total) * 100)
}

// ── Create form ──

const formVisible = ref(false)
const formBusy = ref(false)

const existingNames = computed(() => store.villages.map(v => v.name))

function openCreate() {
  formVisible.value = true
}

function closeForm() {
  formVisible.value = false
}

async function handleSubmit(payload: { name: string; hemisphere: Hemisphere; nativeFruit: NativeFruit | ''; weatherSeed: string }) {
  formBusy.value = true
  try {
    const seed = payload.weatherSeed ? parseInt(payload.weatherSeed, 10) : undefined
    const parsedSeed = seed && !isNaN(seed) ? seed : undefined
    await store.createVillage({
      name: payload.name,
      hemisphere: payload.hemisphere,
      nativeFruit: payload.nativeFruit || undefined,
      weatherSeed: parsedSeed,
    })
    closeForm()
    await loadAll()
  } finally {
    formBusy.value = false
  }
}
</script>

<template>
  <div class="villages">
    <div class="villages-header">
      <div>
        <h1>Your Villages</h1>
        <p class="subtitle">Track collections across your islands.</p>
      </div>
      <button v-if="!formVisible" class="btn-create" @click="openCreate">
        <Plus :size="16" />
        New Village
      </button>
    </div>

    <!-- Create form -->
    <Transition name="dropdown">
      <div v-if="formVisible" class="village-form-shadow">
        <div class="village-form">
          <h2>Create a new village</h2>
          <VillageForm
            submit-label="Create"
            :existing-names="existingNames"
            :loading="formBusy"
            @submit="handleSubmit"
            @cancel="closeForm"
          />
        </div>
      </div>
    </Transition>

    <!-- Village cards with progress -->
    <div v-if="villageData.length > 0" class="village-grid">
      <RouterLink
        v-for="vd in villageData"
        :key="vd.village.id"
        :to="`/v/${vd.village.id}`"
        class="village-card-link"
      >
        <div class="village-card">
          <div class="village-card-header">
            <PatternFlag
              v-if="vd.village.flagPattern"
              :pattern="vd.village.flagPattern"
              :size="3"
              class="village-flag"
            />
            <div class="village-card-info">
              <h3>{{ vd.village.name }}</h3>
              <div class="village-card-details">
                <span><MapPin :size="12" /> {{ vd.village.hemisphere === 'north' ? 'Northern' : 'Southern' }}</span>
                <span v-if="vd.village.nativeFruit">{{ vd.village.nativeFruit }}</span>
              </div>
            </div>
          </div>

          <!-- Overall progress -->
          <div class="overall-progress">
            <div class="overall-bar">
              <div
                class="overall-bar-fill"
                :style="{ width: percentage(overallProgress(vd).collected, overallProgress(vd).total) + '%' }"
              />
            </div>
            <span class="overall-count">
              {{ percentage(overallProgress(vd).collected, overallProgress(vd).total) }}%
            </span>
          </div>

          <!-- Group breakdown -->
          <div class="group-rows">
            <div v-for="group in CATEGORY_GROUPS" :key="group.label" class="group-row">
              <span class="group-label">{{ group.label }}</span>
              <div class="group-bar">
                <div
                  class="group-bar-fill"
                  :style="{ width: percentage(groupProgress(vd, group.categories).collected, groupProgress(vd, group.categories).total) + '%' }"
                />
              </div>
              <span class="group-count">
                {{ groupProgress(vd, group.categories).collected }}/{{ groupProgress(vd, group.categories).total }}
              </span>
            </div>
          </div>
        </div>
      </RouterLink>
    </div>

    <!-- Empty state -->
    <div v-else-if="store.loaded && !loadingCollections" class="placeholder">
      <p>Create your first village to start tracking your collection.</p>
      <div class="placeholder-actions">
        <button v-if="!formVisible" class="btn-create" @click="openCreate">
          <Plus :size="16" />
          Create Village
        </button>
        <RouterLink to="/import" class="btn-import">
          Import from Save File
        </RouterLink>
      </div>
    </div>
  </div>
</template>

<style scoped>
.villages h1 {
  font-size: 2rem;
  font-weight: 900;
  margin: 0;
}

.subtitle {
  color: var(--accent-text-muted);
  margin: 0.25rem 0 0;
}

.villages-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 1.5rem;
}

.btn-create {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  background: var(--accent-primary);
  color: white;
  border: none;
  font-family: var(--font-sans);
  font-weight: 700;
  font-size: 0.85rem;
  padding: 0.5rem 1rem;
  border-radius: 0.7rem 0.9rem 0.8rem 1rem / 0.9rem 0.7rem 1rem 0.8rem;
  cursor: pointer;
  transition: transform 0.1s, filter 0.15s;
}

.btn-create:hover {
  transform: translateY(-1px);
  filter: brightness(1.1);
}

/* Form */

.village-form-shadow {
  filter: drop-shadow(0 8px 24px rgba(107, 79, 46, 0.15));
  margin-bottom: 1.5rem;
}

.village-form {
  background: var(--accent-surface);
  clip-path: url(#blob-panel);
  padding: 2rem 1.75rem;
}

.village-form h2 {
  font-size: 1.1rem;
  font-weight: 800;
  margin: 0 0 1rem;
}

/* Village grid */

.village-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(20rem, 1fr));
  gap: 1rem;
}

.village-card-link {
  text-decoration: none;
  color: inherit;
  filter: drop-shadow(0 2px 8px rgba(107, 79, 46, 0.08));
  transition: transform 0.15s, filter 0.15s;
}

.village-card-link:hover {
  transform: translateY(-2px);
  filter: drop-shadow(0 4px 12px rgba(107, 79, 46, 0.12));
}

.village-card {
  background: var(--accent-surface);
  clip-path: url(#blob-panel);
  padding: 1.25rem 1.5rem;
}

.village-card-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}

.village-flag {
  flex-shrink: 0;
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.village-card-info {
  flex: 1;
  min-width: 0;
}

.village-card-info h3 {
  font-size: 1.1rem;
  font-weight: 800;
  margin: 0 0 0.15rem;
  color: var(--accent-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.village-card-details {
  display: flex;
  gap: 0.75rem;
  font-size: 0.75rem;
  color: var(--accent-text-muted);
  font-weight: 600;
}

.village-card-details span {
  display: flex;
  align-items: center;
  gap: 0.2rem;
  text-transform: capitalize;
}

/* Overall progress */

.overall-progress {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.6rem;
}

.overall-bar {
  flex: 1;
  height: 0.45rem;
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  border-radius: var(--radius-full);
  overflow: hidden;
}

.overall-bar-fill {
  height: 100%;
  background: var(--accent-primary);
  border-radius: var(--radius-full);
  transition: width 0.5s ease;
}

.overall-count {
  font-size: 0.8rem;
  font-weight: 800;
  color: var(--accent-primary);
  min-width: 2.5rem;
  text-align: right;
}

/* Group breakdown */

.group-rows {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.group-row {
  display: grid;
  grid-template-columns: 5.5rem 1fr auto;
  align-items: center;
  gap: 0.5rem;
}

.group-label {
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--accent-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.group-bar {
  height: 0.3rem;
  background: color-mix(in srgb, var(--accent-text-muted) 10%, transparent);
  border-radius: var(--radius-full);
  overflow: hidden;
}

.group-bar-fill {
  height: 100%;
  background: var(--accent-primary);
  border-radius: var(--radius-full);
  transition: width 0.5s ease;
}

.group-count {
  font-size: 0.65rem;
  font-weight: 700;
  color: var(--accent-text-muted);
  min-width: 3rem;
  text-align: right;
}

/* Empty state */

.placeholder-actions {
  display: flex;
  gap: 0.75rem;
  justify-content: center;
  flex-wrap: wrap;
}

.btn-import {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  background: var(--accent-surface);
  color: var(--accent-primary);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 25%, transparent);
  font-family: var(--font-sans);
  font-weight: 700;
  font-size: 0.85rem;
  padding: 0.5rem 1rem;
  border-radius: 0.7rem 0.9rem 0.8rem 1rem / 0.9rem 0.7rem 1rem 0.8rem;
  text-decoration: none;
  transition: transform 0.1s, border-color 0.15s;
}

.btn-import:hover {
  transform: translateY(-1px);
  border-color: var(--accent-primary);
}
</style>
