import type { CollectionEntry, ItemCategory } from "@shared/types";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { invalidateItemStatus } from "@/components/collection/itemStatusCache";
import { collections as collectionsApi } from "@/lib/api";

/** Multi-village collection store. Holds per-village collection entries keyed
 *  by villageId. Data fetches on demand and survives route changes so pages
 *  like the Dashboard and Villages list can share state with the Collection
 *  view, and so incoming live-update messages can mutate the right slot. */
export const useCollectionStore = defineStore("collection", () => {
	const entriesByVillage = ref<Map<string, CollectionEntry[]>>(new Map());
	const loadedVillages = ref<Set<string>>(new Set());
	const loadingVillages = ref<Set<string>>(new Set());
	// In-flight fetches keyed by villageId. Concurrent callers share the same
	// promise so nobody returns early thinking "loading" means "done".
	const pendingByVillage = new Map<string, Promise<void>>();

	/** Derived map: villageId -> category -> Set<itemId> of *collected* items.
	 *  Excludes wishlist-only entries and in_progress achievements. Rebuilt
	 *  whenever any entry changes. Cheap: O(total entries across all villages). */
	const collectedByVillage = computed(() => {
		const result = new Map<string, Map<string, Set<string>>>();
		for (const [villageId, entries] of entriesByVillage.value) {
			const byCategory = new Map<string, Set<string>>();
			for (const entry of entries) {
				if (!entry.status) continue;
				if (entry.category === "achievement" && entry.status === "in_progress") continue;
				if (!byCategory.has(entry.category)) byCategory.set(entry.category, new Set());
				byCategory.get(entry.category)!.add(entry.itemId);
			}
			result.set(villageId, byCategory);
		}
		return result;
	});

	/** Derived O(1) lookup: villageId -> "category:itemId" -> entry.
	 *  Rebuilt alongside collectedByVillage whenever entries change. */
	const entryIndex = computed(() => {
		const result = new Map<string, Map<string, CollectionEntry>>();
		for (const [villageId, entries] of entriesByVillage.value) {
			const map = new Map<string, CollectionEntry>();
			for (const entry of entries) {
				map.set(`${entry.category}:${entry.itemId}`, entry);
			}
			result.set(villageId, map);
		}
		return result;
	});

	// ── Queries ──

	function getEntries(villageId: string): CollectionEntry[] {
		return entriesByVillage.value.get(villageId) ?? [];
	}

	function getEntry(
		villageId: string,
		category: ItemCategory,
		itemId: string,
	): CollectionEntry | undefined {
		return entryIndex.value.get(villageId)?.get(`${category}:${itemId}`);
	}

	function isCollected(villageId: string, category: ItemCategory, itemId: string): boolean {
		return collectedByVillage.value.get(villageId)?.get(category)?.has(itemId) ?? false;
	}

	function collectedSet(villageId: string, category: ItemCategory): Set<string> {
		return collectedByVillage.value.get(villageId)?.get(category) ?? new Set();
	}

	function collectedCount(villageId: string, category: ItemCategory): number {
		return collectedSet(villageId, category).size;
	}

	function collectedByCategory(villageId: string): Map<string, Set<string>> {
		return collectedByVillage.value.get(villageId) ?? new Map();
	}

	function isLoaded(villageId: string): boolean {
		return loadedVillages.value.has(villageId);
	}

	function isLoading(villageId: string): boolean {
		return loadingVillages.value.has(villageId);
	}

	// ── Fetching ──

	/** Fetch entries for a single village. Returns an already-resolved promise
	 *  if the village is loaded, or the in-flight promise if another caller is
	 *  already fetching it. Pass `force: true` to bypass the cache. */
	async function fetchForVillage(villageId: string, force = false): Promise<void> {
		if (!force && loadedVillages.value.has(villageId)) return;
		const existing = pendingByVillage.get(villageId);
		if (existing) return existing;

		const run = (async () => {
			loadingVillages.value.add(villageId);
			try {
				const villageEntries = await collectionsApi.list(villageId);
				entriesByVillage.value.set(villageId, villageEntries);
				loadedVillages.value.add(villageId);
			} finally {
				loadingVillages.value.delete(villageId);
				pendingByVillage.delete(villageId);
			}
		})();
		pendingByVillage.set(villageId, run);
		return run;
	}

	/** Fetch entries for multiple villages. Skips already-loaded / already-
	 *  loading ones, then issues a single batch request for the remainder via
	 *  /api/collections?villageIds=a,b,c. Falls through to the single-village
	 *  endpoint when there's only one to fetch. */
	async function fetchForVillages(villageIds: string[]): Promise<void> {
		// Partition into: already-loaded (skip), already-loading (await the
		// existing in-flight promise), needs-fetch (include in the batch).
		const needsFetch: string[] = [];
		const awaiting: Promise<void>[] = [];
		for (const id of villageIds) {
			if (loadedVillages.value.has(id)) continue;
			const inflight = pendingByVillage.get(id);
			if (inflight) {
				awaiting.push(inflight);
				continue;
			}
			needsFetch.push(id);
		}

		if (needsFetch.length === 0) {
			await Promise.all(awaiting);
			return;
		}

		// A single remaining village doesn't benefit from batching — use the
		// single-village endpoint which shares the same in-flight dedupe path.
		if (needsFetch.length === 1) {
			awaiting.push(fetchForVillage(needsFetch[0]));
			await Promise.all(awaiting);
			return;
		}

		// Batch fetch. Register a shared pending promise for each village so
		// concurrent callers during this fetch await the same work.
		const batchRun = (async () => {
			for (const id of needsFetch) loadingVillages.value.add(id);
			try {
				const byVillage = await collectionsApi.listBatch(needsFetch);
				for (const id of needsFetch) {
					entriesByVillage.value.set(id, byVillage[id] ?? []);
					loadedVillages.value.add(id);
				}
			} finally {
				for (const id of needsFetch) {
					loadingVillages.value.delete(id);
					pendingByVillage.delete(id);
				}
			}
		})();
		for (const id of needsFetch) pendingByVillage.set(id, batchRun);
		awaiting.push(batchRun);
		await Promise.all(awaiting);
	}

	/** Force refetch. Used after bulk imports or live bulk_update messages. */
	async function refetchVillage(villageId: string): Promise<void> {
		await fetchForVillage(villageId, true);
	}

	// ── Mutations (used by local API writes and incoming live updates) ──

	/** Upsert a single entry. Creates a village slot if the village isn't
	 *  loaded yet — this is safe because the next fetch replaces the whole list. */
	function upsertEntry(entry: CollectionEntry) {
		const list = entriesByVillage.value.get(entry.villageId) ?? [];
		const idx = list.findIndex(
			(e) => e.category === entry.category && e.itemId === entry.itemId,
		);
		const next = [...list];
		if (idx !== -1) {
			next[idx] = entry;
		} else {
			next.push(entry);
		}
		entriesByVillage.value.set(entry.villageId, next);
		invalidateItemStatus(entry.category as ItemCategory, entry.itemId);
	}

	/** Remove an entry. No-op if the village isn't loaded or the entry doesn't exist. */
	function removeEntry(villageId: string, category: ItemCategory, itemId: string) {
		const list = entriesByVillage.value.get(villageId);
		if (!list) return;
		const next = list.filter((e) => !(e.category === category && e.itemId === itemId));
		if (next.length === list.length) return;
		entriesByVillage.value.set(villageId, next);
		invalidateItemStatus(category, itemId);
	}

	/** Drop all cached data for a village (e.g. on village_delete live event). */
	function dropVillage(villageId: string) {
		entriesByVillage.value.delete(villageId);
		loadedVillages.value.delete(villageId);
	}

	/** Clear everything (e.g. on sign out). */
	function clear() {
		entriesByVillage.value = new Map();
		loadedVillages.value = new Set();
		loadingVillages.value = new Set();
	}

	return {
		entriesByVillage,
		loadedVillages,
		loadingVillages,
		collectedByVillage,
		getEntries,
		getEntry,
		isCollected,
		collectedSet,
		collectedCount,
		collectedByCategory,
		isLoaded,
		isLoading,
		fetchForVillage,
		fetchForVillages,
		refetchVillage,
		upsertEntry,
		removeEntry,
		dropVillage,
		clear,
	};
});
