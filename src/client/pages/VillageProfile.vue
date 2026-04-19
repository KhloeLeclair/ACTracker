<script setup lang="ts">
import { CATEGORY_LABELS, getExcludedCategories } from "@shared/constants";
import { enumLabel } from "@shared/enums";
import { itemImageUrl } from "@shared/item-image";
import type { GameItem, Hemisphere, ItemCategory, NativeFruit, Village } from "@shared/types";
import {
	type CategoryNode,
	COLLECTION_TREE,
	getCollectionGroups,
	pathForNode,
} from "@/lib/collection-tree";
import { AlertTriangle, Check, ChevronDown, ChevronRight, Heart, MapPin, Pencil, Trash2, TreePalm, X } from "lucide-vue-next";
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import ItemImage from "@/components/collection/ItemImage.vue";
import CategoryTrackingForm from "@/components/forms/CategoryTrackingForm.vue";
import VillageForm from "@/components/forms/VillageForm.vue";
import TurnipCard from "@/components/turnips/TurnipCard.vue";
import { Modal } from "@/components/ui/modal";
import PatternFlag from "@/components/ui/PatternFlag.vue";
import WeatherDisplay from "@/components/village/WeatherDisplay.vue";
import { usePageTitle } from "@/composables/usePageTitle";
import { collections as collectionsApi } from "@/lib/api";
import { useCollectionStore } from "@/stores/collection";
import { useItemDetailStore } from "@/stores/itemDetail";
import { useItemStore } from "@/stores/items";
import { useVillageStore } from "@/stores/village";

const route = useRoute();
const router = useRouter();
const villageStore = useVillageStore();
const itemDetailStore = useItemDetailStore();
const itemStore = useItemStore();
const collectionStore = useCollectionStore();

const villageId = computed(() => route.params.villageId as string);

// Village info
const village = ref<Village | null>(null);
const loading = ref(true);

usePageTitle(() => village.value?.name ?? null);

// Resolved item data for villagers and wishlisted items
const villagerItems = ref<GameItem[]>([]);
const wishlistItems = ref<GameItem[]>([]);

const isOwner = computed(() => {
	if (!village.value || !villageStore.villages.length) return false;
	return villageStore.villages.some((v) => v.id === village.value!.id);
});

// Edit modal
const editModalOpen = ref(false);
const editBusy = ref(false);

const editInitialName = computed(() => village.value?.name ?? "");
const editInitialHemisphere = computed<Hemisphere>(() => village.value?.hemisphere ?? "north");
const editInitialFruit = computed<NativeFruit | "">(
	() => (village.value?.nativeFruit ?? "") as NativeFruit | "",
);
const editInitialWeatherSeed = computed(() => village.value?.weatherSeed?.toString() ?? "");
const editExistingNames = computed(() =>
	villageStore.villages.filter((v) => v.id !== village.value?.id).map((v) => v.name),
);

const villageFormRef = ref<InstanceType<typeof VillageForm> | null>(null);
const trackingFormRef = ref<InstanceType<typeof CategoryTrackingForm> | null>(null);
const trackingExpanded = ref(false);

function openEdit() {
	if (!village.value) return;
	trackingExpanded.value = false;
	editModalOpen.value = true;
}

async function saveEdit() {
	if (!village.value || !villageFormRef.value?.valid) return;
	editBusy.value = true;
	try {
		const payload = villageFormRef.value.getPayload();
		const seed = payload.weatherSeed ? parseInt(payload.weatherSeed, 10) : undefined;
		const parsedSeed = seed && !Number.isNaN(seed) ? seed : undefined;
		const excludedCategories = trackingFormRef.value?.getExcluded() ?? [];
		await villageStore.updateVillage(village.value.id, {
			name: payload.name,
			hemisphere: payload.hemisphere,
			nativeFruit: payload.nativeFruit || undefined,
			weatherSeed: parsedSeed ?? null,
			excludedCategories,
		});
		village.value = {
			...village.value,
			name: payload.name,
			hemisphere: payload.hemisphere,
			nativeFruit: payload.nativeFruit || null,
			weatherSeed: parsedSeed ?? null,
			excludedCategories,
		};
		editModalOpen.value = false;
	} finally {
		editBusy.value = false;
	}
}

// Delete confirm modal
const deleteModalOpen = ref(false);
const deleteReady = ref(false);
const deleting = ref(false);
let deleteTimer: ReturnType<typeof setTimeout> | null = null;

function openDeleteConfirm() {
	deleteReady.value = false;
	deleteModalOpen.value = true;
	if (deleteTimer) clearTimeout(deleteTimer);
	deleteTimer = setTimeout(() => {
		deleteReady.value = true;
	}, 1000);
}

function closeDeleteConfirm() {
	deleteModalOpen.value = false;
	deleteReady.value = false;
	if (deleteTimer) {
		clearTimeout(deleteTimer);
		deleteTimer = null;
	}
}

async function confirmDelete() {
	if (!village.value || !deleteReady.value) return;
	deleting.value = true;
	try {
		await villageStore.deleteVillage(village.value.id);
		deleteModalOpen.value = false;
		router.push("/villages");
	} finally {
		deleting.value = false;
	}
}

const accessDenied = ref(false);

async function fetchData() {
	loading.value = true;
	accessDenied.value = false;
	try {
		const [villageInfo] = await Promise.all([
			collectionsApi.villageInfo(villageId.value),
			collectionStore.fetchForVillage(villageId.value, true),
			itemStore.fetchCategorySummary(),
		]);
		village.value = villageInfo;
		const villageEntries = collectionStore.getEntries(villageId.value);

		// Resolve current villagers
		const currentVillagerEntries = villageEntries.filter(
			(e) => e.category === "villager" && e.status === "current",
		);
		if (currentVillagerEntries.length > 0) {
			const resolved = await itemStore.fetchItemsByIds(
				currentVillagerEntries.map((e) => e.itemId),
			);
			villagerItems.value = resolved.sort((a, b) => a.name.localeCompare(b.name));
		} else {
			villagerItems.value = [];
		}

		// Resolve wishlisted items
		const wishlistEntries = villageEntries.filter((e) => e.wishlisted);
		if (wishlistEntries.length > 0) {
			const resolved = await itemStore.fetchItemsByIds(wishlistEntries.map((e) => e.itemId));
			wishlistItems.value = resolved.sort((a, b) => a.name.localeCompare(b.name));
		} else {
			wishlistItems.value = [];
		}
	} catch (err: any) {
		if (err?.status === 403) {
			accessDenied.value = true;
		} else {
			village.value = null;
		}
	} finally {
		loading.value = false;
	}
}

watch(villageId, () => fetchData(), { immediate: true });

// Progress helpers — sourced from the shared store so live updates flow in
function collectedCount(category: ItemCategory): number {
	return collectionStore.collectedCount(villageId.value, category);
}

function totalCount(category: ItemCategory): number {
	return itemStore.getCategoryCount(category);
}

const excludedCategories = computed(() => getExcludedCategories(village.value));

function groupProgress(categories: ItemCategory[]): {
	collected: number;
	total: number;
} {
	let collected = 0;
	let total = 0;
	for (const cat of categories) {
		if (excludedCategories.value.has(cat)) continue;
		collected += collectedCount(cat);
		total += totalCount(cat);
	}
	return { collected, total };
}

function percentage(collected: number, total: number): number {
	if (total === 0) return 0;
	return Math.round((collected / total) * 100);
}

/** Tree-derived group list shared with the mega menu and other
 *  progress surfaces — one entry per top-level collection tree node,
 *  each with its immediate children flattened to item categories. */
const collectionGroups = computed(() => getCollectionGroups());

/** Sum all itemCategories under a group so the top progress bar and
 *  summary text reflect every card beneath it. Deduped upstream in
 *  collectSources, so the sum is safe even when a child spans several
 *  categories. */
function categoriesForGroup(group: { children: Array<{ itemCategories: ItemCategory[] }> }): ItemCategory[] {
	const set = new Set<ItemCategory>();
	for (const child of group.children) {
		for (const cat of child.itemCategories) set.add(cat);
	}
	return [...set];
}

function routeForNode(node: CategoryNode) {
	const segs = pathForNode(node);
	return {
		name: "collection" as const,
		params: {
			villageId: villageId.value,
			top: segs[0] ?? "",
			mid: segs[1] ?? "",
			leaf: segs[2] ?? "",
		},
	};
}

/** Cap per wishlist bucket — keeps the village page compact. Chosen so a
 *  bucket fills two rows of a 4-column grid: 7 items + a "+N more" tile. */
const WISHLIST_BUCKET_CAP = 7;

/** Canonical item-category order, derived by walking the collection tree
 *  depth-first. Matches the ordering used by the tree-driven progress
 *  surfaces below. */
const CATEGORY_ORDER: ItemCategory[] = (() => {
	const order: ItemCategory[] = [];
	const seen = new Set<ItemCategory>();
	function walk(n: CategoryNode) {
		if (n.itemCategory && !seen.has(n.itemCategory)) {
			seen.add(n.itemCategory);
			order.push(n.itemCategory);
		}
		for (const child of n.children ?? []) walk(child);
	}
	walk(COLLECTION_TREE);
	return order;
})();

/** Shallowest node that either IS a leaf for this category, or has a
 *  direct child leaf for it. "Furniture" beats "Furnishings" (Furnishings
 *  has no direct furniture leaf — it routes through the Furniture parent)
 *  and beats "Ceiling" (a grandchild leaf). Handles categories that only
 *  exist as standalone leaves too (Villagers, Flooring). */
function nodeForCategoryScope(category: ItemCategory): CategoryNode {
	let best: CategoryNode | null = null;
	let bestDepth = Infinity;
	function matches(n: CategoryNode): boolean {
		if (n.itemCategory === category) return true;
		for (const child of n.children ?? []) {
			if (child.itemCategory === category) return true;
		}
		return false;
	}
	function walk(n: CategoryNode, depth: number) {
		if (matches(n) && depth < bestDepth) {
			best = n;
			bestDepth = depth;
		}
		for (const child of n.children ?? []) walk(child, depth + 1);
	}
	walk(COLLECTION_TREE, 0);
	return best ?? COLLECTION_TREE;
}

interface WishlistBucket {
	category: ItemCategory;
	label: string;
	items: GameItem[];
	visible: GameItem[];
	overflow: number;
	moreRoute: ReturnType<typeof routeForNode> & { query: { status: string } };
}

const wishlistBuckets = computed<WishlistBucket[]>(() => {
	const byCat = new Map<ItemCategory, GameItem[]>();
	for (const item of wishlistItems.value) {
		const cat = item.category as ItemCategory;
		const list = byCat.get(cat);
		if (list) list.push(item);
		else byCat.set(cat, [item]);
	}
	const buckets: WishlistBucket[] = [];
	for (const cat of CATEGORY_ORDER) {
		const items = byCat.get(cat);
		if (!items || items.length === 0) continue;
		const visible = items.slice(0, WISHLIST_BUCKET_CAP);
		const overflow = items.length - visible.length;
		const base = routeForNode(nodeForCategoryScope(cat));
		buckets.push({
			category: cat,
			label: CATEGORY_LABELS[cat],
			items,
			visible,
			overflow,
			moreRoute: { ...base, query: { status: "wishlisted" } },
		});
	}
	return buckets;
});

// Detail modal — global store, shared across the app.
function openDetail(item: GameItem) {
	itemDetailStore.open(item, { contextVillageId: villageId.value });
}
</script>

<template>
  <div class="village-profile">
    <div v-if="loading" class="placeholder">Loading...</div>

    <div v-else-if="accessDenied" class="placeholder">
      <h2>Collection is private</h2>
      <p>This user's collection is not publicly visible.</p>
    </div>

    <div v-else-if="!village" class="placeholder">Village not found.</div>

    <template v-else>
      <!-- Village header -->
      <div class="village-hero-shadow">
        <div class="village-hero">
          <PatternFlag
            v-if="village.flagPattern"
            :pattern="village.flagPattern"
            :size="5"
          />
          <div class="village-hero-info">
            <div class="village-hero-title-row">
              <h1 class="page-title">{{ village.name }}</h1>
              <RouterLink
                v-if="(village as any).ownerSlug && !isOwner"
                :to="`/u/${(village as any).ownerSlug}`"
                class="village-owner-link"
              >
                <img
                  v-if="(village as any).ownerAvatar"
                  :src="(village as any).ownerAvatar"
                  class="owner-avatar"
                />
                {{ (village as any).ownerName ?? (village as any).ownerSlug }}
              </RouterLink>
              <span v-else-if="isOwner" class="village-hero-badge">Your island</span>
            </div>
            <div class="village-hero-details">
              <span><MapPin :size="14" /> {{ village.hemisphere === 'north' ? 'Northern' : 'Southern' }} hemisphere</span>
              <span v-if="village.nativeFruit"><TreePalm :size="14" /> {{ village.nativeFruit }}</span>
            </div>
          </div>
          <div v-if="isOwner" class="village-hero-actions">
            <button class="btn-action" @click="openEdit" title="Edit village">
              <Pencil :size="14" />
            </button>
            <button class="btn-action btn-delete" @click="openDeleteConfirm" title="Delete village">
              <Trash2 :size="14" />
            </button>
          </div>
        </div>
      </div>

      <!-- Edit modal -->
      <Modal :open="editModalOpen" @close="editModalOpen = false">
        <h2 class="modal-title">Edit village</h2>
        <VillageForm
          ref="villageFormRef"
          :initial-name="editInitialName"
          :initial-hemisphere="editInitialHemisphere"
          :initial-fruit="editInitialFruit"
          :initial-weather-seed="editInitialWeatherSeed"
          :existing-names="editExistingNames"
          :loading="editBusy"
          hide-actions
        />

        <div class="tracking-section">
          <button type="button" class="tracking-toggle" @click="trackingExpanded = !trackingExpanded">
            <component :is="trackingExpanded ? ChevronDown : ChevronRight" :size="14" />
            <span class="tracking-section-title">Tracked Categories</span>
          </button>
          <template v-if="trackingExpanded">
            <p class="tracking-section-hint">Choose which categories count toward completion progress.</p>
            <CategoryTrackingForm
              ref="trackingFormRef"
              :excluded-categories="village.excludedCategories"
            />
          </template>
        </div>

        <div class="form-actions">
          <button
            type="button"
            class="ac-btn ac-btn--primary ac-btn--sm"
            :disabled="editBusy || !villageFormRef?.valid"
            @click="saveEdit"
          >
            <Check :size="14" />
            Save
          </button>
          <button type="button" class="ac-btn ac-btn--ghost ac-btn--sm" @click="editModalOpen = false">
            <X :size="14" />
            Cancel
          </button>
        </div>
      </Modal>

      <!-- Delete confirm modal -->
      <Modal :open="deleteModalOpen" @close="closeDeleteConfirm">
        <div class="delete-confirm">
          <AlertTriangle :size="32" class="delete-icon" />
          <h2 class="modal-title">Delete {{ village.name }}?</h2>
          <p class="delete-warning">
            This will permanently delete this village and all its collection data, checklists, and progress. This action cannot be undone.
          </p>
          <div class="form-actions delete-actions">
            <button
              class="ac-btn ac-btn--danger ac-btn--sm"
              :disabled="!deleteReady || deleting"
              @click="confirmDelete"
            >
              <Trash2 :size="14" />
              {{ deleteReady ? 'Delete village' : 'Wait...' }}
            </button>
            <button type="button" class="btn-cancel" @click="closeDeleteConfirm">
              Cancel
            </button>
          </div>
        </div>
      </Modal>

      <!-- Weather (only if village has a weather seed set) -->
      <WeatherDisplay :village="village" />

      <!-- Turnips (only if recorded for the current week) -->
      <div class="turnip-section">
        <TurnipCard :village="village" :show-village-name="false" />
      </div>

      <!-- Current villagers -->
      <section v-if="villagerItems.length > 0" class="villagers-section">
        <h2 class="section-title">Current Residents</h2>
        <div class="villager-grid">
          <div
            v-for="v in villagerItems"
            :key="v.id"
            class="villager-card card-hover"
            @click="openDetail(v)"
          >
            <img
              v-if="itemImageUrl(v)"
              :src="itemImageUrl(v)!"
              :alt="v.name"
              class="villager-avatar"
              loading="lazy"
            />
            <div class="villager-info">
              <span class="villager-name">{{ v.name }}</span>
              <span class="villager-species text-meta">{{ (v.data as any)?.species }} · {{ enumLabel("Personality", (v.data as any)?.personality) }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- Wishlist -->
      <section v-if="wishlistBuckets.length > 0" class="wishlist-section">
        <h2 class="section-title"><Heart :size="16" /> Wishlist</h2>
        <div
          v-for="bucket in wishlistBuckets"
          :key="bucket.category"
          class="wishlist-bucket"
        >
          <div class="wishlist-bucket-header">
            <RouterLink :to="bucket.moreRoute" class="subsection-title">
              {{ bucket.label }}
            </RouterLink>
            <span class="wishlist-bucket-count">{{ bucket.items.length }}</span>
          </div>
          <div class="wishlist-grid">
            <div
              v-for="item in bucket.visible"
              :key="item.id"
              class="wishlist-item"
              @click="openDetail(item)"
            >
              <ItemImage
                v-if="itemImageUrl(item)"
                :item="item"
                :alt="item.name"
                img-class="wishlist-item-icon"
              />
              <div class="wishlist-item-text">
                <span class="wishlist-item-name">{{ item.name }}</span>
              </div>
            </div>
            <RouterLink
              v-if="bucket.overflow > 0"
              :to="bucket.moreRoute"
              class="wishlist-item wishlist-more"
            >
              <span class="wishlist-more-label">+{{ bucket.overflow }} more</span>
            </RouterLink>
          </div>
        </div>
      </section>

      <!-- Collection progress -->
      <section class="progress-sections">
        <div v-for="group in collectionGroups" :key="group.node.id" class="progress-group">
          <div class="group-header">
            <RouterLink :to="routeForNode(group.node)" class="subsection-title">
              {{ group.node.label }}
            </RouterLink>
            <span class="group-summary">
              {{ groupProgress(categoriesForGroup(group)).collected }}
              / {{ groupProgress(categoriesForGroup(group)).total }}
            </span>
          </div>

          <div class="group-progress-bar">
            <div
              class="group-progress-fill"
              :style="{
                width: percentage(
                  groupProgress(categoriesForGroup(group)).collected,
                  groupProgress(categoriesForGroup(group)).total
                ) + '%'
              }"
            />
          </div>

          <div class="progress-cards">
            <RouterLink
              v-for="child in group.children"
              :key="child.node.id"
              :to="routeForNode(child.node)"
              class="progress-card"
            >
              <span class="card-label">{{ child.node.label }}</span>
              <div class="progress-bar">
                <div
                  class="progress-fill"
                  :style="{
                    width: percentage(
                      groupProgress(child.itemCategories).collected,
                      groupProgress(child.itemCategories).total,
                    ) + '%',
                  }"
                />
              </div>
              <span class="card-count">
                {{ groupProgress(child.itemCategories).collected }}
                / {{ groupProgress(child.itemCategories).total }}
              </span>
            </RouterLink>
          </div>
        </div>
      </section>

      <!-- Detail modal is mounted globally in App.vue via useItemDetailStore. -->
    </template>
  </div>
</template>

<style scoped>
.village-profile {
  max-width: 72rem;
}

/* Village hero */

.village-hero-shadow {
  filter: drop-shadow(0 4px 12px rgba(107, 79, 46, 0.1));
  margin-bottom: var(--space-9);
}

.village-hero {
  background: var(--accent-surface);
  clip-path: url(#blob-panel);
  padding: var(--space-9) var(--space-9);
  display: flex;
  align-items: center;
  gap: var(--space-6);
}

.village-hero-info {
  flex: 1;
}

.village-hero h1 {
  margin-bottom: var(--space-2);
}

.village-hero-details {
  display: flex;
  gap: var(--space-7);
  font-size: var(--text-base);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
}

.village-hero-details span {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.village-hero-title-row {
  display: flex;
  align-items: center;
  gap: var(--space-5);
  margin-bottom: var(--space-2);
}

.village-hero-title-row h1 {
  margin: 0;
}

.owner-avatar {
  width: 1.25rem;
  height: 1.25rem;
  border-radius: var(--radius-full);
  object-fit: cover;
}

.village-owner-link {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  text-decoration: none;
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-sm);
  transition: background 0.15s, color 0.15s;
  flex-shrink: 0;
}

.village-owner-link:hover {
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
}

.village-hero-badge {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  padding: var(--space-1) var(--space-4);
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}

/* Owner actions */

.village-hero-actions {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  flex-shrink: 0;
}

.btn-action {
  display: flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  color: var(--accent-text-muted);
  cursor: pointer;
  padding: var(--space-2);
  border-radius: var(--radius-sm);
  transition: color 0.15s, background 0.15s;
}

.btn-action:hover {
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
}

.btn-delete:hover {
  color: var(--color-rose-500);
  background: color-mix(in srgb, var(--color-rose-500) 8%, transparent);
}

/* Modal forms */


/* Delete confirm */

.delete-confirm {
  text-align: center;
}

.delete-icon {
  color: var(--color-rose-500);
  margin-bottom: var(--space-3);
}

.delete-warning {
  font-size: var(--text-base);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  line-height: 1.5;
  margin: var(--space-3) 0 0;
}

.delete-actions {
  justify-content: center;
  margin-top: var(--space-7);
}



/* Current villagers */

.villagers-section {
  margin-bottom: var(--space-9);
}


.villager-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
  gap: var(--space-4);
}

.villager-card {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-3) var(--space-5);
  background: var(--accent-surface);
  border-radius: var(--radius-blob-subtle);
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
}


.villager-avatar {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: var(--radius-full);
  object-fit: contain;
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
  flex-shrink: 0;
}

.villager-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.villager-name {
  font-size: var(--text-base);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}


/* Turnip row wrapper — matches the bottom spacing of the other sections on
   this page. The shared TurnipCard doesn't bake in its own margin because on
   the dashboard the `.turnips-list` wrapper manages spacing with `gap`. */
.turnip-section {
  margin-bottom: var(--space-9);
}

/* Wishlist */

.wishlist-section {
  margin-bottom: var(--space-9);
}

.wishlist-section h2 {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-rose-400);
}

.wishlist-bucket {
  margin-top: var(--space-5);
}

.wishlist-bucket:first-of-type {
  margin-top: var(--space-3);
}

.wishlist-bucket-header {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.wishlist-bucket-count {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
}

.wishlist-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
}

@media (max-width: 48rem) {
  .wishlist-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.wishlist-more {
  justify-content: center;
  color: var(--accent-text-muted);
  text-decoration: none;
}

.wishlist-more:hover {
  color: var(--accent-text);
}

.wishlist-more-label {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
}

.wishlist-item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-4);
  background: var(--accent-surface);
  border-radius: var(--radius-blob-xs);
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
}

.wishlist-item:hover {
  background: color-mix(in srgb, var(--color-rose-400) 6%, var(--accent-surface));
  transform: translateY(-1px);
}

.wishlist-item-icon,
:deep(.wishlist-item-icon) {
  width: 1.75rem;
  height: 1.75rem;
  object-fit: contain;
  flex-shrink: 0;
}

.wishlist-item-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.wishlist-item-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Progress */

.progress-sections {
  display: flex;
  flex-direction: column;
  gap: var(--space-9);
}

.group-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: var(--space-2);
}

.group-header h2 {
  /* Upper-case + accent-color decoration on top of .subsection-title */
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-primary);
  margin: 0;
}

.group-summary {
  font-size: var(--text-base);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
}

.group-progress-bar {
  height: 0.4rem;
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  border-radius: var(--radius-full);
  margin-bottom: var(--space-5);
  overflow: hidden;
}

.group-progress-fill {
  height: 100%;
  background: var(--accent-primary);
  border-radius: var(--radius-full);
  transition: width 0.5s ease;
}

.progress-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
  gap: var(--space-5);
}

.progress-card {
  display: block;
  background: var(--accent-surface);
  clip-path: url(#blob-panel);
  filter: drop-shadow(0 2px 6px rgba(107, 79, 46, 0.08));
  padding: var(--space-6);
  text-decoration: none;
  transition: transform 0.15s, filter 0.15s;
}

.progress-card:hover {
  transform: translateY(-2px);
  filter: drop-shadow(0 4px 12px rgba(107, 79, 46, 0.12));
}

.card-label {
  font-weight: var(--weight-medium);
  color: var(--accent-text);
  font-size: var(--text-md);
}

.progress-bar {
  height: 0.5rem;
  background: color-mix(in srgb, var(--accent-primary) 15%, transparent);
  border-radius: var(--radius-full);
  margin: var(--space-3) 0 var(--space-2);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: var(--accent-primary);
  border-radius: var(--radius-full);
  transition: width 0.3s ease;
}

.card-count {
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
}

/* Edit modal actions */

.form-actions {
  display: flex;
  gap: var(--space-3);
  margin-top: var(--space-6);
}

/* Category tracking section in edit modal */

.tracking-section {
  margin-top: var(--space-6);
  padding-top: var(--space-5);
  border-top: 1px solid color-mix(in srgb, var(--accent-text-muted) 15%, transparent);
}

.tracking-toggle {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  color: var(--accent-text);
  font-family: var(--font-sans);
}

.tracking-toggle:hover {
  color: var(--accent-primary);
}

.tracking-section-title {
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
}

.tracking-section-hint {
  font-size: var(--text-xs);
  color: var(--accent-text-muted);
  margin: var(--space-2) 0 var(--space-4);
}
</style>
