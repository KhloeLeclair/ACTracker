<script setup lang="ts">
import { getExcludedCategories } from "@shared/constants";
import type { Hemisphere, ItemCategory, NativeFruit, Village } from "@shared/types";
import { MapPin, Plus } from "lucide-vue-next";
import { computed, ref, watch } from "vue";
import VillageForm from "@/components/forms/VillageForm.vue";
import PatternFlag from "@/components/ui/PatternFlag.vue";
import { getCollectionGroups } from "@/lib/collection-tree";
import { useCollectionStore } from "@/stores/collection";
import { useItemStore } from "@/stores/items";
import { useVillageStore } from "@/stores/village";

const store = useVillageStore();
const itemStore = useItemStore();
const collectionStore = useCollectionStore();

// ── Collection progress data (backed by shared store) ──

interface VillageCollectionData {
	village: Village;
	collectedByCategory: Map<string, Set<string>>;
}

async function loadAll() {
	if (!store.villages.length) return;
	await Promise.all([
		itemStore.fetchCategorySummary(),
		collectionStore.fetchForVillages(store.villages.map((v) => v.id)),
	]);
}

watch(
	() => store.loaded,
	(loaded) => {
		if (loaded) loadAll();
	},
	{ immediate: true },
);

const villageData = computed<VillageCollectionData[]>(() =>
	store.villages.map((village) => ({
		village,
		collectedByCategory: collectionStore.collectedByCategory(village.id),
	})),
);

const collectionGroups = computed(() => getCollectionGroups());

function totalCount(category: ItemCategory): number {
	return itemStore.getCategoryCount(category);
}

function groupProgress(
	vd: VillageCollectionData,
	categories: ItemCategory[],
): { collected: number; total: number } {
	const excluded = getExcludedCategories(vd.village);
	let collected = 0;
	let total = 0;
	for (const cat of categories) {
		if (excluded.has(cat)) continue;
		collected += vd.collectedByCategory.get(cat)?.size ?? 0;
		total += totalCount(cat);
	}
	return { collected, total };
}

function categoriesForGroup(
	group: ReturnType<typeof getCollectionGroups>[number],
): ItemCategory[] {
	const set = new Set<ItemCategory>();
	for (const child of group.children) {
		for (const cat of child.itemCategories) set.add(cat);
	}
	return [...set];
}

function overallProgress(vd: VillageCollectionData): {
	collected: number;
	total: number;
} {
	let collected = 0;
	let total = 0;
	for (const group of collectionGroups.value) {
		const p = groupProgress(vd, categoriesForGroup(group));
		collected += p.collected;
		total += p.total;
	}
	return { collected, total };
}

function percentage(collected: number, total: number): number {
	if (total === 0) return 0;
	return Math.round((collected / total) * 100);
}

// ── Create form ──

const formVisible = ref(false);
const formBusy = ref(false);

const existingNames = computed(() => store.villages.map((v) => v.name));

function openCreate() {
	formVisible.value = true;
}

function closeForm() {
	formVisible.value = false;
}

async function handleSubmit(payload: {
	name: string;
	hemisphere: Hemisphere;
	nativeFruit: NativeFruit | "";
	weatherSeed: string;
}) {
	formBusy.value = true;
	try {
		const seed = payload.weatherSeed ? parseInt(payload.weatherSeed, 10) : undefined;
		const parsedSeed = seed && !Number.isNaN(seed) ? seed : undefined;
		await store.createVillage({
			name: payload.name,
			hemisphere: payload.hemisphere,
			nativeFruit: payload.nativeFruit || undefined,
			weatherSeed: parsedSeed,
		});
		closeForm();
		await loadAll();
	} finally {
		formBusy.value = false;
	}
}
</script>

<template>
  <div class="villages">
    <div class="villages-header">
      <div>
        <h1 class="page-title">Your Villages</h1>
        <p class="subtitle">Track collections across your islands.</p>
      </div>
      <button v-if="!formVisible" class="ac-btn ac-btn--primary" @click="openCreate">
        <Plus :size="16" />
        New Village
      </button>
    </div>

    <!-- Create form -->
    <Transition name="dropdown">
      <div v-if="formVisible" class="village-form-shadow">
        <div class="village-form">
          <h2 class="modal-title">Create a new village</h2>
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
            <div class="village-card-info flex-min">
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
            <div v-for="group in collectionGroups" :key="group.node.id" class="group-row">
              <span class="group-label">{{ group.node.label }}</span>
              <div class="group-bar">
                <div
                  class="group-bar-fill"
                  :style="{ width: percentage(groupProgress(vd, categoriesForGroup(group)).collected, groupProgress(vd, categoriesForGroup(group)).total) + '%' }"
                />
              </div>
              <span class="group-count">
                {{ groupProgress(vd, categoriesForGroup(group)).collected }}/{{ groupProgress(vd, categoriesForGroup(group)).total }}
              </span>
            </div>
          </div>
        </div>
      </RouterLink>
    </div>

    <!-- Empty state -->
    <div v-else-if="store.loaded" class="placeholder">
      <p>Create your first village to start tracking your collection.</p>
      <div class="placeholder-actions">
        <button v-if="!formVisible" class="ac-btn ac-btn--primary" @click="openCreate">
          <Plus :size="16" />
          Create Village
        </button>
        <RouterLink to="/import" class="ac-btn ac-btn--outline">
          Import from Save File
        </RouterLink>
      </div>
    </div>
  </div>
</template>

<style scoped>
.subtitle {
  color: var(--accent-text-muted);
  margin: var(--space-1) 0 0;
}

.villages-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: var(--space-8);
}


/* Form */

.village-form-shadow {
  filter: drop-shadow(0 8px 24px rgba(107, 79, 46, 0.15));
  margin-bottom: var(--space-8);
}

.village-form {
  background: var(--accent-surface);
  clip-path: url(#blob-panel);
  padding: var(--space-9) var(--space-8);
}


/* Village grid */

.village-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(20rem, 1fr));
  gap: var(--space-6);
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
  padding: var(--space-7) var(--space-8);
}

.village-card-header {
  display: flex;
  align-items: center;
  gap: var(--space-5);
  margin-bottom: var(--space-5);
}

.village-flag {
  flex-shrink: 0;
  border-radius: var(--radius-sm);
  overflow: hidden;
}


.village-card-info h3 {
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
  margin: 0 0 0.15rem;
  color: var(--accent-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.village-card-details {
  display: flex;
  gap: var(--space-5);
  font-size: var(--text-xs);
  color: var(--accent-text-muted);
  font-weight: var(--weight-normal);
}

.village-card-details span {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  text-transform: capitalize;
}

/* Overall progress */

.overall-progress {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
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
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  color: var(--accent-primary);
  min-width: 2.5rem;
  text-align: right;
}

/* Group breakdown */

.group-rows {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.group-row {
  display: grid;
  grid-template-columns: 5.5rem 1fr auto;
  align-items: center;
  gap: var(--space-3);
}

.group-label {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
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
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  min-width: 3rem;
  text-align: right;
}

/* Empty state */

.placeholder-actions {
  display: flex;
  gap: var(--space-5);
  justify-content: center;
  flex-wrap: wrap;
}

</style>
