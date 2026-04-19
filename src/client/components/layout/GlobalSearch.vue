<script setup lang="ts">
import { CATEGORY_LABELS } from "@shared/constants";
import { itemImageUrl } from "@shared/item-image";
import {
	extractTextQuery,
	hasTagClauses,
	parseQuery,
	search as runSearch,
} from "@shared/item-search";
import type { GameItem, ItemCategory } from "@shared/types";
import { useDebounceFn } from "@vueuse/core";
import { CornerDownLeft, Search, X } from "lucide-vue-next";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import ItemImage from "@/components/collection/ItemImage.vue";
import { useItemName } from "@/composables/useItemName";
import { type SearchResponse, search as searchApi } from "@/lib/api";
import { useItemDetailStore } from "@/stores/itemDetail";
import { useItemStore } from "@/stores/items";

/**
 * Global header search. Queries items + the user's villages + friends through
 * the unified /search endpoint, grouped into sections. Cmd/Ctrl+K opens it and
 * focuses the input. Clicking a result navigates to the relevant page.
 */

const router = useRouter();
const itemDetail = useItemDetailStore();
const itemStore = useItemStore();
const { formatName } = useItemName(ref(null));

const query = ref("");
const open = ref(false);
const loading = ref(false);
const results = ref<SearchResponse>({});
const activeIndex = ref(0);
const inputRef = ref<HTMLInputElement | null>(null);
const rootRef = ref<HTMLElement | null>(null);

let activeAbort: AbortController | null = null;

const ITEM_LIMIT = 8;

/** Eagerly load every catalog category so client-side search has the
 *  full item set to work against. Fires once per session — the JSON
 *  files are HTTP-cached so repeat visits are effectively free. Fire
 *  and forget; doSearch awaits this promise so the first search after
 *  mount still returns correct results even if the warm-up is in
 *  flight. */
let catalogWarm: Promise<unknown> | null = null;
function ensureCatalog(): Promise<unknown> {
	if (!catalogWarm) {
		catalogWarm = (async () => {
			const summary = await itemStore.fetchCategorySummary();
			await Promise.all(
				summary.map((s) => itemStore.fetchCategory(s.category as ItemCategory)),
			);
		})();
	}
	return catalogWarm;
}

const doSearch = useDebounceFn(async () => {
	const raw = query.value.trim();
	if (raw.length < 2) {
		results.value = {};
		loading.value = false;
		return;
	}
	activeAbort?.abort();
	const controller = new AbortController();
	activeAbort = controller;
	loading.value = true;

	// Parse once and fan out. Items always run client-side against the
	// static catalog. Villages/friends only get a server round-trip when
	// the query is pure free text — any tag operator means the user is
	// item-searching and those data sources don't carry tags anyway, so
	// a server call would just return zero results.
	const parsed = parseQuery(raw);
	const textOnly = extractTextQuery(parsed);
	const shouldQueryServer = !hasTagClauses(parsed) && textOnly.length >= 2;

	try {
		const [serverRes] = await Promise.all([
			shouldQueryServer
				? searchApi.query(textOnly, {
						include: ["villages", "friends"],
						villageLimit: 5,
						friendLimit: 5,
						signal: controller.signal,
					})
				: Promise.resolve({ villages: [], friends: [] }),
			ensureCatalog(),
		]);
		if (controller.signal.aborted) return;

		const itemIds = parsed.empty
			? []
			: runSearch(itemStore.searchIndex, parsed, { limit: ITEM_LIMIT });
		const items: GameItem[] = [];
		for (const id of itemIds) {
			const item = itemStore.getItem(id);
			if (item) items.push(item);
		}

		results.value = {
			items,
			villages: serverRes.villages,
			friends: serverRes.friends,
		};
		activeIndex.value = 0;
	} catch (err: any) {
		if (err?.name === "AbortError") return;
		results.value = {};
	} finally {
		if (activeAbort === controller) activeAbort = null;
		loading.value = false;
	}
}, 200);

watch(query, () => {
	if (query.value.trim().length >= 2) {
		loading.value = true;
		doSearch();
	} else {
		results.value = {};
		loading.value = false;
	}
});

// Flat list of hits (items → villages → friends) for keyboard navigation.
interface FlatHit {
	kind: "item" | "village" | "friend";
	index: number; // index into its source array
}
const flatHits = computed<FlatHit[]>(() => {
	const flat: FlatHit[] = [];
	(results.value.items ?? []).forEach((_, i) => flat.push({ kind: "item", index: i }));
	(results.value.villages ?? []).forEach((_, i) => flat.push({ kind: "village", index: i }));
	(results.value.friends ?? []).forEach((_, i) => flat.push({ kind: "friend", index: i }));
	return flat;
});

const hasAnyResults = computed(() => flatHits.value.length > 0);

function isActive(kind: FlatHit["kind"], index: number) {
	const hit = flatHits.value[activeIndex.value];
	return hit && hit.kind === kind && hit.index === index;
}

function navigateItem(item: GameItem) {
	itemDetail.open(item);
	close();
}

function viewAllResults() {
	const q = query.value.trim();
	if (q.length < 2) return;
	router.push({ name: "search", query: { q } });
	close();
}

function navigateVillage(villageId: string) {
	router.push(`/v/${villageId}`);
	close();
}

function navigateFriend(slug: string | null, id: string) {
	if (slug) {
		router.push(`/u/${slug}`);
	} else {
		// No share slug — fall back to the friend's first village via ID-based
		// lookup. The friends page handles the case where they haven't opted in.
		router.push(`/friends?focus=${id}`);
	}
	close();
}

function openAndFocus() {
	open.value = true;
	nextTick(() => inputRef.value?.focus());
}

function close() {
	open.value = false;
	query.value = "";
	results.value = {};
	activeIndex.value = 0;
}

function onKeydown(e: KeyboardEvent) {
	if (e.key === "Escape") {
		close();
		return;
	}
	if (e.key === "Enter") {
		// Enter always goes to the full search page regardless of highlight
		// state — use arrow-keys + click (or the explicit "View all" row) to
		// pick an individual result.
		e.preventDefault();
		viewAllResults();
		return;
	}
	if (!hasAnyResults.value) return;
	if (e.key === "ArrowDown") {
		e.preventDefault();
		activeIndex.value = (activeIndex.value + 1) % flatHits.value.length;
	} else if (e.key === "ArrowUp") {
		e.preventDefault();
		activeIndex.value = (activeIndex.value - 1 + flatHits.value.length) % flatHits.value.length;
	}
}

function onGlobalKeydown(e: KeyboardEvent) {
	if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
		e.preventDefault();
		openAndFocus();
	}
}

function onDocumentClick(e: MouseEvent) {
	if (!open.value) return;
	const path = e.composedPath();
	if (rootRef.value && !path.includes(rootRef.value)) close();
}

onMounted(() => {
	document.addEventListener("keydown", onGlobalKeydown);
	document.addEventListener("click", onDocumentClick);
	// Warm the catalog in the background so the first search is instant.
	// Fire and forget — doSearch awaits it anyway if it hasn't finished.
	ensureCatalog().catch(() => {
		/* non-critical */
	});
});
onUnmounted(() => {
	document.removeEventListener("keydown", onGlobalKeydown);
	document.removeEventListener("click", onDocumentClick);
});
</script>

<template>
  <div ref="rootRef" class="global-search">
    <button
      v-if="!open"
      class="global-search-trigger"
      title="Search (Ctrl+K)"
      @click="openAndFocus"
    >
      <Search :size="16" />
      <span class="global-search-label">Search…</span>
      <kbd class="global-search-kbd">Ctrl K</kbd>
    </button>

    <div v-else class="global-search-box">
      <Search :size="16" class="global-search-icon" />
      <input
        ref="inputRef"
        v-model="query"
        type="text"
        placeholder="Search items, villages, friends…"
        class="global-search-input"
        @keydown="onKeydown"
      />
      <button class="global-search-clear" title="Close" @click="close">
        <X :size="14" />
      </button>

      <div v-if="query.trim().length >= 2" class="global-search-results">
        <p v-if="loading && !hasAnyResults" class="gs-prompt">Searching…</p>
        <p v-else-if="!hasAnyResults" class="gs-prompt">No results for "{{ query }}".</p>

        <template v-else>
          <section v-if="results.items?.length" class="gs-section">
            <h4 class="gs-heading">Items</h4>
            <button
              v-for="(item, idx) in results.items"
              :key="item.id"
              type="button"
              class="gs-row"
              :class="{ active: isActive('item', idx) }"
              @click="navigateItem(item)"
              @mouseenter="activeIndex = idx"
            >
              <ItemImage
                v-if="itemImageUrl(item)"
                :item="item"
                :alt="item.name"
                img-class="gs-thumb"
              />
              <span class="gs-name">{{ formatName(item.name) }}</span>
              <span class="gs-meta">{{ CATEGORY_LABELS[item.category as ItemCategory] ?? item.category }}</span>
            </button>
          </section>

          <section v-if="results.villages?.length" class="gs-section">
            <h4 class="gs-heading">Villages</h4>
            <button
              v-for="(v, idx) in results.villages"
              :key="v.id"
              type="button"
              class="gs-row"
              :class="{ active: isActive('village', idx) }"
              @click="navigateVillage(v.id)"
              @mouseenter="activeIndex = (results.items?.length ?? 0) + idx"
            >
              <img
                v-if="v.ownerImage"
                :src="v.ownerImage"
                :alt="v.ownerName"
                class="gs-thumb gs-thumb-round"
              />
              <span class="gs-name">{{ v.name }}</span>
              <span class="gs-meta">{{ v.owned ? 'Your village' : v.ownerName }}</span>
            </button>
          </section>

          <section v-if="results.friends?.length" class="gs-section">
            <h4 class="gs-heading">Friends</h4>
            <button
              v-for="(f, idx) in results.friends"
              :key="f.id"
              type="button"
              class="gs-row"
              :class="{ active: isActive('friend', idx) }"
              @click="navigateFriend(f.shareSlug, f.id)"
              @mouseenter="activeIndex = (results.items?.length ?? 0) + (results.villages?.length ?? 0) + idx"
            >
              <img v-if="f.image" :src="f.image" :alt="f.name" class="gs-thumb gs-thumb-round" />
              <span class="gs-name">{{ f.name }}</span>
              <span class="gs-meta">Friend</span>
            </button>
          </section>

          <button type="button" class="gs-view-all" @click="viewAllResults">
            <Search :size="14" />
            <span>View all results for "{{ query.trim() }}"</span>
            <span class="gs-view-all-kbd"><CornerDownLeft :size="12" /></span>
          </button>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.global-search {
  position: relative;
  width: 100%;
  max-width: 28rem;
}

.global-search-trigger {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  padding: var(--space-2) var(--space-5);
  background: var(--accent-surface);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 15%, transparent);
  border-radius: var(--radius-md);
  color: var(--accent-text-muted);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s;
}

.global-search-trigger:hover {
  color: var(--accent-primary);
  border-color: color-mix(in srgb, var(--accent-primary) 30%, transparent);
}

.global-search-label {
  flex: 1;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.global-search-kbd {
  font-family: var(--font-sans);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  background: color-mix(in srgb, var(--accent-text-muted) 12%, transparent);
  padding: 0.1rem var(--space-2);
  border-radius: var(--radius-sm);
}

.global-search-box {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  background: var(--accent-surface);
  border: 2px solid var(--accent-primary);
  border-radius: var(--radius-md);
  padding: 0 var(--space-2) 0 var(--space-4);
  position: relative;
}

.global-search-icon {
  color: var(--accent-text-muted);
  flex-shrink: 0;
}

.global-search-input {
  flex: 1;
  border: none;
  background: none;
  outline: none;
  font-family: var(--font-sans);
  font-size: var(--text-base);
  font-weight: var(--weight-normal);
  color: var(--accent-text);
  padding: var(--space-2) 0;
  min-width: 0;
}

.global-search-clear {
  display: flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  color: var(--accent-text-muted);
  cursor: pointer;
  padding: var(--space-1);
  border-radius: var(--radius-sm);
}

.global-search-clear:hover {
  color: var(--accent-text);
  background: color-mix(in srgb, var(--accent-text-muted) 15%, transparent);
}

.global-search-results {
  position: absolute;
  top: calc(100% + 0.4rem);
  left: 0;
  right: 0;
  max-height: 28rem;
  overflow-y: auto;
  background: var(--accent-surface);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  padding: var(--space-2);
  z-index: 60;
}

.gs-prompt {
  padding: var(--space-5);
  margin: 0;
  color: var(--accent-text-muted);
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  text-align: center;
}

.gs-section + .gs-section {
  margin-top: var(--space-2);
}

.gs-heading {
  font-size: var(--text-2xs);
  font-weight: var(--weight-bold);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--accent-primary);
  margin: var(--space-1) var(--space-3) var(--space-1);
}

.gs-row {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  width: 100%;
  padding: var(--space-2) var(--space-3);
  background: none;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--accent-text);
  text-align: left;
  cursor: pointer;
  font-family: var(--font-sans);
}

.gs-row.active,
.gs-row:hover {
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
}

.gs-thumb,
:deep(.gs-thumb) {
  width: 1.75rem;
  height: 1.75rem;
  object-fit: contain;
  flex-shrink: 0;
}

.gs-thumb-round {
  border-radius: var(--radius-full);
  object-fit: cover;
}

.gs-name {
  flex: 1;
  font-size: var(--text-base);
  font-weight: var(--weight-medium);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gs-meta {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  flex-shrink: 0;
}

.gs-view-all {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  margin-top: var(--space-2);
  padding: var(--space-3) var(--space-4);
  background: color-mix(in srgb, var(--accent-primary) 6%, transparent);
  border: none;
  border-radius: var(--radius-sm);
  color: var(--accent-primary);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  cursor: pointer;
}

.gs-view-all:hover {
  background: color-mix(in srgb, var(--accent-primary) 14%, transparent);
}

.gs-view-all > span:nth-child(2) {
  flex: 1;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gs-view-all-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.1rem var(--space-2);
  background: color-mix(in srgb, var(--accent-primary) 14%, transparent);
  border-radius: var(--radius-sm);
  color: var(--accent-primary);
}
</style>
