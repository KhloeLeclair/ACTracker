import {
	createIndex,
	indexItems,
	type ItemSearchIndex,
	parseQuery,
	search,
} from "@shared/item-search";
import type { GameItem, ItemCategory } from "@shared/types";
import { defineStore } from "pinia";
import { ref, shallowRef } from "vue";

/** Entry shape inside the catalog manifest — one per category. */
interface CatalogManifestEntry {
	file: string;
	count: number;
}

interface CatalogManifest {
	generated_at: string;
	categories: Record<string, CatalogManifestEntry>;
}

/** Static catalog store. All item reference data is served as per-category
 *  content-hashed JSON files under `/data/` with an immutable cache. The
 *  store fetches a small `manifest.json` once per session to discover the
 *  current filenames, then lazily pulls each category's JSON on first use.
 *  Already-loaded categories stay in memory for the whole session, and
 *  subsequent page visits are free since the browser caches the JSON.
 *
 *  Legacy `/api/items/*` routes still exist on the server for
 *  server-side joins (friend-aware queries, cross-user filters) but the
 *  client no longer calls them. */
export const useItemStore = defineStore("items", () => {
	/** Loaded items grouped by category — populated lazily by fetchCategory. */
	const itemsByCategory = ref<Map<ItemCategory, GameItem[]>>(new Map());
	/** Flat lookup by item ID. Populated alongside itemsByCategory so
	 *  fetchItemsByIds and getItem are O(1) once the containing category
	 *  has been loaded. */
	const itemsById = ref<Map<string, GameItem>>(new Map());
	/** Search index, kept in sync with the loaded categories. shallowRef
	 *  because the index's internal Maps are mutated in place — Vue
	 *  doesn't need (or want) deep reactivity over a 50k+ entry tag map. */
	const searchIndex = shallowRef<ItemSearchIndex>(createIndex());

	/** Single in-flight manifest promise so concurrent callers share one
	 *  request and we never hit /data/manifest.json more than once per
	 *  session cold start. */
	let manifestPromise: Promise<CatalogManifest> | null = null;

	/** Per-category in-flight fetch promises. Dedupes concurrent callers
	 *  for the same category and also gates `fetchItemsByIds` so it can
	 *  wait for an ongoing category load instead of firing a redundant
	 *  request. */
	const pendingCategory = new Map<ItemCategory, Promise<GameItem[]>>();

	function ensureManifest(): Promise<CatalogManifest> {
		if (!manifestPromise) {
			manifestPromise = fetch("/data/manifest.json", { cache: "default" }).then((res) => {
				if (!res.ok) throw new Error(`Catalog manifest fetch failed: ${res.status}`);
				return res.json() as Promise<CatalogManifest>;
			});
		}
		return manifestPromise;
	}

	async function fetchCategory(category: ItemCategory): Promise<GameItem[]> {
		const cached = itemsByCategory.value.get(category);
		if (cached) return cached;

		const pending = pendingCategory.get(category);
		if (pending) return pending;

		const run = (async () => {
			const manifest = await ensureManifest();
			const entry = manifest.categories[category];
			if (!entry) {
				throw new Error(`No catalog entry for category "${category}"`);
			}
			const res = await fetch(`/data/${entry.file}`, { cache: "default" });
			if (!res.ok) {
				throw new Error(`Catalog fetch for ${category} failed: ${res.status}`);
			}
			const items = (await res.json()) as GameItem[];
			itemsByCategory.value.set(category, items);
			for (const item of items) {
				itemsById.value.set(item.id, item);
			}
			indexItems(searchIndex.value, items);
			return items;
		})();

		pendingCategory.set(category, run);
		try {
			return await run;
		} finally {
			pendingCategory.delete(category);
		}
	}

	/** Return the item count for a category. Reads from the manifest when
	 *  available (no category fetch required), falls back to the loaded
	 *  items length if somebody calls this synchronously after
	 *  fetchCategory has populated the map. Returns 0 if neither is known
	 *  yet — callers should await fetchCategorySummary first if they
	 *  need a guaranteed-accurate count. */
	function getCategoryCount(category: ItemCategory): number {
		const loaded = itemsByCategory.value.get(category);
		if (loaded) return loaded.length;
		// Without awaiting the manifest we can't read synchronously, so
		// the caller should fetchCategorySummary on mount. Return 0 as
		// the safe default.
		return 0;
	}

	/** Summary shape kept compatible with the old categorySummary API so
	 *  existing components that read `count`/`category` keep working. */
	const categorySummary = ref<Array<{ category: string; count: number }>>([]);
	const summaryLoaded = ref(false);

	async function fetchCategorySummary() {
		if (summaryLoaded.value) return categorySummary.value;
		const manifest = await ensureManifest();
		categorySummary.value = Object.entries(manifest.categories)
			.map(([category, entry]) => ({ category, count: entry.count }))
			.sort((a, b) => a.category.localeCompare(b.category));
		summaryLoaded.value = true;
		return categorySummary.value;
	}

	/** Fetch specific items by id. Pulls whole category bundles when an
	 *  id's category isn't loaded yet; the whole-bundle load is fine since
	 *  the JSON is cached at the edge and browser. For multiple ids in the
	 *  same missing category this still fires only one request. */
	async function fetchItemsByIds(ids: string[]): Promise<GameItem[]> {
		const missingCategories = new Set<ItemCategory>();
		for (const id of ids) {
			if (itemsById.value.has(id)) continue;
			const dash = id.indexOf("-");
			if (dash <= 0) continue;
			const category = id.slice(0, dash) as ItemCategory;
			missingCategories.add(category);
		}
		if (missingCategories.size > 0) {
			await Promise.all([...missingCategories].map((c) => fetchCategory(c)));
		}
		return ids
			.map((id) => itemsById.value.get(id))
			.filter((item): item is GameItem => item !== undefined);
	}

	function getItem(id: string): GameItem | undefined {
		return itemsById.value.get(id);
	}

	/** Run a search query against the in-memory index. Ensures the
	 *  category bundle is loaded first (if a category is given), so the
	 *  index has the items it needs to evaluate against. Without a
	 *  category, callers are expected to have fetched whatever categories
	 *  they want included.
	 *
	 *  Returns IDs in name-sorted order. Use `getItem` to materialize. */
	async function searchCategory(
		category: ItemCategory,
		rawQuery: string,
		limit?: number,
	): Promise<string[]> {
		await fetchCategory(category);
		const parsed = parseQuery(rawQuery);
		return search(searchIndex.value, parsed, { category, limit });
	}

	return {
		itemsByCategory,
		itemsById,
		categorySummary,
		summaryLoaded,
		searchIndex,
		fetchCategorySummary,
		getCategoryCount,
		fetchCategory,
		fetchItemsByIds,
		getItem,
		searchCategory,
	};
});
