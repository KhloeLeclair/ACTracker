<script setup lang="ts">
import { CATEGORY_LABELS, CATEGORY_STATUSES, STATUS_LABELS } from "@shared/constants";
import { itemImageUrl } from "@shared/item-image";
import {
	parseQuery,
	search as runSearch,
} from "@shared/item-search";
import type { CollectionStatus, GameItem, ItemCategory } from "@shared/types";
import { useLocalStorage } from "@vueuse/core";
import { ArrowUpAZ, Filter, Hash, Heart, LayoutGrid, List } from "lucide-vue-next";
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AchievementTierDots from "@/components/collection/AchievementTierDots.vue";
import CategoryTile from "@/components/collection/CategoryTile.vue";
import CollectionVillageSwitcher from "@/components/collection/CollectionVillageSwitcher.vue";
import ItemImage from "@/components/collection/ItemImage.vue";
import StatusCheckbox from "@/components/collection/StatusCheckbox.vue";
import TagFilterPanel, { type TagFilter } from "@/components/collection/TagFilterPanel.vue";
import SearchInput from "@/components/ui/SearchInput.vue";
import VirtualGrid from "@/components/ui/VirtualGrid.vue";
import VirtualList from "@/components/ui/VirtualList.vue";
import { useItemName } from "@/composables/useItemName";
import { usePageTitle } from "@/composables/usePageTitle";
import { collections as collectionsApi } from "@/lib/api";
import {
	breadcrumbForNode,
	type CategoryNode,
	categoriesForNode,
	collectSources,
	COLLECTION_TREE,
	isLeaf,
	itemMatchesNode,
	pathForNode,
	resolveUrlPath,
} from "@/lib/collection-tree";
import { useCollectionStore } from "@/stores/collection";
import { useItemDetailStore } from "@/stores/itemDetail";
import { useItemStore } from "@/stores/items";
import { useVillageStore } from "@/stores/village";
import { useVillageCacheStore } from "@/stores/villageCache";

const route = useRoute();
const router = useRouter();
const villageStore = useVillageStore();
const collectionStore = useCollectionStore();
const itemStore = useItemStore();
const itemDetailStore = useItemDetailStore();

// Resolve village ID from URL — '_active'/'_first' means use the first village
const urlVillageId = computed(() => route.params.villageId as string);
const isAliasVillageId = (v: string) => v === "_active" || v === "_first";
const villageId = computed(() => {
	if (isAliasVillageId(urlVillageId.value)) {
		return villageStore.villages[0]?.id ?? null;
	}
	return urlVillageId.value;
});

// Resolve the alias to a concrete ID in the URL as soon as one is
// available. Keeps share links stable (the alias would resolve to the
// wrong village for a different user) and avoids the need for every
// link-builder to know whether it should pass the alias or a real ID.
// Uses replace so the alias URL never lands in history.
watch(
	[urlVillageId, () => villageStore.villages[0]?.id],
	([alias, firstId]) => {
		if (!isAliasVillageId(alias) || !firstId) return;
		router.replace({
			name: "collection" as const,
			params: {
				villageId: firstId,
				top: route.params.top ?? "",
				mid: route.params.mid ?? "",
				leaf: route.params.leaf ?? "",
			},
			query: route.query,
			hash: route.hash,
		});
	},
	{ immediate: true },
);
const isOwner = computed(() => {
	if (!villageId.value) return false;
	return villageStore.villages.some((v) => v.id === villageId.value);
});

// Village info via cache (name + flag pattern)
const villageCache = useVillageCacheStore();
const cachedVillage = computed(() => {
	if (!villageId.value) return null;
	return villageCache.getVillage(villageId.value);
});
const villageName = computed(() => cachedVillage.value?.name ?? null);
const villageFlagPattern = computed(() => cachedVillage.value?.flagPattern ?? null);
const { formatName } = useItemName(villageName);

/** Current node in the collection tree, derived from the three
 *  optional path segments. Graceful on unknown segments: unresolvable
 *  ids short-circuit at the deepest matchable ancestor so a stale link
 *  lands the user at a meaningful place rather than a 404. */
const currentNode = computed<CategoryNode>(() => {
	const segments = [
		route.params.top,
		route.params.mid,
		route.params.leaf,
	].filter((s): s is string => typeof s === "string" && s.length > 0);
	return resolveUrlPath(segments);
});

const isRootNode = computed(() => currentNode.value === COLLECTION_TREE);
const isLeafNode = computed(() => isLeaf(currentNode.value));
const childNodes = computed(() => currentNode.value.children ?? []);
/** Visible children — when filters are active, hide tiles with zero matches. */
const visibleChildren = computed(() => {
	if (!isFiltered.value) return childNodes.value;
	return childNodes.value.filter((child) => (childCounts.value[child.id] ?? 0) > 0);
});
const breadcrumb = computed(() => breadcrumbForNode(currentNode.value));
const label = computed(() => currentNode.value.label);

usePageTitle(() => (villageName.value ? `${villageName.value}'s ${label.value}` : label.value));

/** Status filter vocabulary depends on the category in scope. For
 *  leaf nodes with a single itemCategory we pull the matching
 *  CATEGORY_STATUSES row. Parent nodes cover mixed categories so the
 *  status filter is hidden — the vocabularies differ (a "donated"
 *  critter isn't the same action as a "donated" piece of art in every
 *  category) and a merged set would be ambiguous. */
const statuses = computed(() => {
	const cat = currentNode.value.itemCategory;
	if (!cat) return [];
	return CATEGORY_STATUSES[cat] ?? [];
});
const isCritter = computed(() => {
	const cat = currentNode.value.itemCategory;
	return cat === "bug" || cat === "fish" || cat === "sea_creature";
});
/** Back-compat shim for bits of the template that still reach for a
 *  single-category value (collection store wrappers, openDetail
 *  contextVillageId). Falls back to the first source category when
 *  the user is at a parent node that covers multiple. */
const category = computed<ItemCategory>(() => {
	const cat = currentNode.value.itemCategory;
	if (cat) return cat;
	const first = collectSources(currentNode.value)[0];
	return (first?.category ?? "villager") as ItemCategory;
});

// Items list
const allItems = ref<GameItem[]>([]);
const loading = ref(false);
const totalItems = ref(0);

// UI state — view prefs persist in localStorage; transient filters live
// in the URL query so they're shareable, back-button safe, and survive
// reloads without leaking into other sessions via localStorage.
const filtersVisible = ref(false);
const viewMode = useLocalStorage<"grid" | "table">("actracker-collection-view", "grid");
const hideCompleted = useLocalStorage<boolean>("actracker-collection-hide-completed", false);
const sortMode = useLocalStorage<"alpha" | "game">("actracker-collection-sort", "alpha");

// ── URL-backed transient filter state ──
// Format:
//   ?q=<text>              searchQuery
//   ?status=<value>        statusFilter (CollectionStatus | "wishlisted")
//   ?tag=<kind:value>      tagFilters (repeatable; "!" prefix = negated)
// Node navigation drops `tag` but preserves `q`/`status` — see hrefForNode.

function parseTagParam(raw: string): TagFilter | null {
	const negated = raw.startsWith("!");
	const rest = negated ? raw.slice(1) : raw;
	const colon = rest.indexOf(":");
	if (colon <= 0 || colon === rest.length - 1) return null;
	return { kind: rest.slice(0, colon), value: rest.slice(colon + 1), negated };
}
function serializeTag(f: TagFilter): string {
	return `${f.negated ? "!" : ""}${f.kind}:${f.value}`;
}
function readQueryString(key: string): string {
	const v = route.query[key];
	return typeof v === "string" ? v : "";
}
function readQueryArray(key: string): string[] {
	const v = route.query[key];
	if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string");
	if (typeof v === "string" && v.length > 0) return [v];
	return [];
}
function updateQuery(patch: Record<string, string | string[] | undefined>) {
	const next: Record<string, string | string[]> = {};
	// Preserve any existing query keys we don't touch.
	for (const [k, v] of Object.entries(route.query)) {
		if (k in patch) continue;
		if (typeof v === "string") next[k] = v;
		else if (Array.isArray(v))
			next[k] = v.filter((x): x is string => typeof x === "string");
	}
	for (const [k, v] of Object.entries(patch)) {
		if (v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) continue;
		next[k] = v;
	}
	router.replace({ query: next });
}

const searchQuery = computed<string>({
	get: () => readQueryString("q"),
	set: (v) => updateQuery({ q: v || undefined }),
});
const statusFilter = computed<CollectionStatus | "wishlisted" | "">({
	get: () => readQueryString("status") as CollectionStatus | "wishlisted" | "",
	set: (v) => updateQuery({ status: v || undefined }),
});
const tagFilters = computed<TagFilter[]>({
	get: () =>
		readQueryArray("tag")
			.map(parseTagParam)
			.filter((f): f is TagFilter => f !== null),
	set: (v) => updateQuery({ tag: v.length === 0 ? undefined : v.map(serializeTag) }),
});

/** All categories in the current node's scope — for tag filter panel. */
const nodeCategories = computed(() => categoriesForNode(currentNode.value));

/** Clear all URL-backed filters in a single router.replace. Must be one
 *  call — route.query doesn't flush between synchronous replaces, so
 *  separate writes would each re-read the stale query and clobber each
 *  other's removals. `hideCompleted` is localStorage and updates directly. */
function clearAllFilters() {
	updateQuery({ q: undefined, status: undefined, tag: undefined });
	hideCompleted.value = false;
}

/** Total count of all active filters for the badge on the toggle button. */
const activeFilterCount = computed(() => {
	let count = tagFilters.value.length;
	if (statusFilter.value) count++;
	if (hideCompleted.value) count++;
	if (searchQuery.value) count++;
	return count;
});

// Detail modal — delegated to the global useItemDetailStore so cross-item
// drill-down links share one modal instance with a navigation stack.
function openDetail(item: GameItem) {
	itemDetailStore.open(item, { contextVillageId: villageId.value ?? null });
}

/** Build a router location for any node in the tree. Passes the
 *  three segment slots via named params; missing slots are empty
 *  strings, which Vue Router treats as absent segments. */
function hrefForNode(node: CategoryNode) {
	const segs = pathForNode(node);
	// Preserve search + status across node navigation so drilling into a
	// subcategory keeps the user's text query and status filter. Tag
	// filters are intentionally dropped — their valid values differ across
	// categories, so carrying them over would leave stale pills that match
	// nothing.
	const query: Record<string, string> = {};
	if (searchQuery.value) query.q = searchQuery.value;
	if (statusFilter.value) query.status = statusFilter.value;
	return {
		name: "collection" as const,
		params: {
			villageId: urlVillageId.value,
			top: segs[0] ?? "",
			mid: segs[1] ?? "",
			leaf: segs[2] ?? "",
		},
		query,
	};
}

function navigateToNode(node: CategoryNode) {
	router.push(hrefForNode(node));
}

function switchVillage(newVillageId: string) {
	const segs = pathForNode(currentNode.value);
	router.push({
		name: "collection" as const,
		params: {
			villageId: newVillageId,
			top: segs[0] ?? "",
			mid: segs[1] ?? "",
			leaf: segs[2] ?? "",
		},
		query: route.query,
	});
}

/** Cached item count per child node, for the tile badges. When filters
 *  are active, counts come from displayItems so tiles reflect the search.
 *  When no filters are active, counts come from the full loaded data. */
const childCounts = computed<Record<string, number>>(() => {
	if (isFiltered.value) {
		// Count from filtered items — group by which child node each belongs to
		const out: Record<string, number> = {};
		for (const child of childNodes.value) out[child.id] = 0;
		for (const item of displayItems.value) {
			for (const child of childNodes.value) {
				if (itemMatchesNode(item, child)) {
					out[child.id]++;
					break;
				}
			}
		}
		return out;
	}
	// Unfiltered — use full category data for speed
	const out: Record<string, number> = {};
	for (const child of childNodes.value) {
		const sources = collectSources(child);
		let n = 0;
		for (const src of sources) {
			const list = itemStore.itemsByCategory.get(src.category);
			if (!list) continue;
			if (src.subcategory) {
				for (const item of list) {
					const sub = (item.data as Record<string, unknown> | null)?.subcategory;
					if (sub === src.subcategory) n++;
				}
			} else {
				n += list.length;
			}
		}
		out[child.id] = n;
	}
	return out;
});

// Search is now text-only — tag filtering is handled by the dedicated
// TagFilterPanel. No autocomplete suggestions needed for the search box.

// Fetch every category in the current node's scope (parallel, shared
// store cache), then union + subcategory-filter via `itemMatchesNode`.
// Guards against stale navigation via a captured nodeId snapshot.
async function fetchItems() {
	loading.value = true;
	try {
		const node = currentNode.value;
		const nodeId = node.id;
		const cats = categoriesForNode(node);
		const lists = await Promise.all(cats.map((c) => itemStore.fetchCategory(c)));
		// Guard against stale navigation — if the user switched nodes
		// while we were fetching, discard.
		if (currentNode.value.id !== nodeId) return;
		const merged: GameItem[] = [];
		for (const list of lists) {
			for (const item of list) {
				if (itemMatchesNode(item, node)) merged.push(item);
			}
		}
		allItems.value = merged;
		totalItems.value = merged.length;
	} finally {
		loading.value = false;
	}
}

// Village validity
const notFound = ref(false);
const accessDenied = ref(false);

// Fetch collection for the village in the URL
async function fetchCollection() {
	if (!villageId.value) return;
	try {
		await collectionStore.fetchForVillage(villageId.value);
		notFound.value = false;
		accessDenied.value = false;
	} catch (err: any) {
		if (err.status === 404) {
			notFound.value = true;
		} else if (err.status === 403) {
			accessDenied.value = true;
		}
	}
}

// Village-scoped wrappers for the multi-village store — kept so template
// expressions stay short.
function storeIsCollected(cat: ItemCategory, id: string): boolean {
	return villageId.value ? collectionStore.isCollected(villageId.value, cat, id) : false;
}
function storeGetEntry(cat: ItemCategory, id: string) {
	return villageId.value ? collectionStore.getEntry(villageId.value, cat, id) : undefined;
}
const storeLoaded = computed(() =>
	villageId.value ? collectionStore.isLoaded(villageId.value) : false,
);

async function validateAndFetchVillage() {
	if (!villageId.value) return;
	try {
		await villageCache.resolve(villageId.value);
		notFound.value = false;
	} catch {
		notFound.value = true;
	}
}

// Single watcher — prevents double-fetching when the tree node and
// village change in the same tick. Items only depend on the node;
// collection/village validation depend on both, so run them once.
let lastNodeId: string | null = null;
watch(
	[() => currentNode.value.id, villageId],
	() => {
		if (currentNode.value.id !== lastNodeId) {
			lastNodeId = currentNode.value.id;
			fetchItems();
		}
		fetchCollection();
		validateAndFetchVillage();
	},
	{ immediate: true },
);

// Filtered + sorted items
const displayItems = computed(() => {
	let items = [...allItems.value];

	// Search filter — delegated to the shared item-search module. Plain
	// text like "red" still works as a name substring match (the parser
	// treats it as a name clause), and the operator syntax like
	// "color:red -style:cute" is available for power users. Only runs
	// when the user has actually typed something.
	//
	// At leaf nodes we scope the search to the single category for speed.
	// At parent nodes we skip category scoping — `allItems` already only
	// contains items matching the current tree node, so the search filters
	// within that pre-narrowed set. This lets a search at /collection
	// or /collection/misc find items across all child categories.
	if (searchQuery.value.trim()) {
		const parsed = parseQuery(searchQuery.value);
		if (!parsed.empty) {
			const hitIds = new Set(
				runSearch(itemStore.searchIndex, parsed, {
					category: isLeafNode.value ? category.value : undefined,
				}),
			);
			items = items.filter((item) => hitIds.has(item.id));
		}
	}

	// Status filter — uses the item's own category for the lookup so
	// parent nodes that span multiple categories work correctly.
	if (statusFilter.value) {
		items = items.filter((item) => {
			const entry = storeGetEntry(item.category as ItemCategory, item.id);
			if (statusFilter.value === "wishlisted") return entry?.wishlisted === true;
			return entry?.status === statusFilter.value;
		});
	}

	// Hide completed — checks against each item's own category's max
	// status rather than a single global one, so it works at parent nodes.
	if (hideCompleted.value) {
		items = items.filter((item) => {
			const cat = item.category as ItemCategory;
			const catStatuses = CATEGORY_STATUSES[cat] ?? [];
			const maxStatus = catStatuses[catStatuses.length - 1];
			if (!maxStatus) return true;
			const entry = storeGetEntry(cat, item.id);
			return entry?.status !== maxStatus;
		});
	}

	// Tag filters — applied after text/status/completion filters so the
	// candidate set for pill counts reflects the narrowed list.
	if (tagFilters.value.length > 0) {
		const includes = new Map<string, Set<string>>();
		const excludes = new Map<string, Set<string>>();
		for (const f of tagFilters.value) {
			const target = f.negated ? excludes : includes;
			if (!target.has(f.kind)) target.set(f.kind, new Set());
			target.get(f.kind)!.add(f.value);
		}
		const index = itemStore.searchIndex;
		items = items.filter((item) => {
			const itemTags = index.itemTags.get(item.id) ?? [];
			// Includes: for each kind, the item must have at least one of
			// the selected values (OR within kind, AND across kinds).
			for (const [kind, values] of includes) {
				const has = itemTags.some(
					(t) => t.kind === kind && values.has(t.value),
				);
				if (!has) return false;
			}
			// Excludes: item must NOT have any of the excluded values.
			for (const [kind, values] of excludes) {
				const has = itemTags.some(
					(t) => t.kind === kind && values.has(t.value),
				);
				if (has) return false;
			}
			return true;
		});
	}

	// Sort
	if (sortMode.value === "alpha") {
		items.sort((a, b) => a.name.localeCompare(b.name));
	} else {
		// Game order — use the number field from data
		items.sort((a, b) => {
			const numA = (a.data as any)?.number ?? 9999;
			const numB = (b.data as any)?.number ?? 9999;
			return numA - numB;
		});
	}

	return items;
});

/** Collected count across the *entire* node scope — sums per-source
 *  category collected sets and, for sources scoped to a subcategory,
 *  intersects with the matching items so we don't over-count siblings. */
const collectedCount = computed(() => {
	if (!villageId.value) return 0;
	const sources = collectSources(currentNode.value);
	let n = 0;
	for (const src of sources) {
		const set = collectionStore.collectedSet(villageId.value, src.category);
		if (set.size === 0) continue;
		if (!src.subcategory) {
			n += set.size;
			continue;
		}
		const list = itemStore.itemsByCategory.get(src.category);
		if (!list) continue;
		for (const item of list) {
			if (!set.has(item.id)) continue;
			const sub = (item.data as Record<string, unknown> | null)?.subcategory;
			if (sub === src.subcategory) n++;
		}
	}
	return n;
});
/** True when any of the filters (search, status, hide-completed, tags)
 *  would cause `displayItems` to contain fewer rows than the full category.
 *  Used to conditionally surface the "N matching" count next to the
 *  collected count so users have instant feedback on how narrow their
 *  current search is. */
const isFiltered = computed(
	() =>
		Boolean(searchQuery.value.trim()) || Boolean(statusFilter.value) ||
		hideCompleted.value || tagFilters.value.length > 0,
);

/** Item IDs in scope before tag filters are applied — used by the tag
 *  filter panel to show accurate counts per value. This is the set after
 *  text search + status + hide-completed, so counts reflect those
 *  narrowings but not the tag selections themselves. */
const preTtagCandidateIds = computed(() => {
	let items = [...allItems.value];
	if (searchQuery.value.trim()) {
		const parsed = parseQuery(searchQuery.value);
		if (!parsed.empty) {
			const hitIds = new Set(
				runSearch(itemStore.searchIndex, parsed, {
					category: isLeafNode.value ? category.value : undefined,
				}),
			);
			items = items.filter((item) => hitIds.has(item.id));
		}
	}
	if (statusFilter.value) {
		items = items.filter((item) => {
			const entry = storeGetEntry(item.category as ItemCategory, item.id);
			if (statusFilter.value === "wishlisted") return entry?.wishlisted === true;
			return entry?.status === statusFilter.value;
		});
	}
	if (hideCompleted.value) {
		items = items.filter((item) => {
			const cat = item.category as ItemCategory;
			const catStatuses = CATEGORY_STATUSES[cat] ?? [];
			const maxStatus = catStatuses[catStatuses.length - 1];
			if (!maxStatus) return true;
			const entry = storeGetEntry(cat, item.id);
			return entry?.status !== maxStatus;
		});
	}
	return new Set(items.map((i) => i.id));
});
const currentMonth = new Date().getMonth() + 1;

function isAvailableNow(item: GameItem): boolean {
	if (!isCritter.value) return false;
	const data = item.data as Record<string, unknown> | null;
	const key =
		(villageStore.activeVillage?.hemisphere ?? "north") === "north"
			? "north_months"
			: "south_months";
	const months = data?.[key] as number[] | undefined;
	return months?.includes(currentMonth) ?? false;
}

// Status cycling — only works if the user owns this village
async function cycleStatus(item: GameItem) {
	if (!isOwner.value || !villageId.value) return;

	const cat = item.category as ItemCategory;
	const validStatuses = CATEGORY_STATUSES[cat] ?? [];
	if (validStatuses.length === 0) return;

	const entry = storeGetEntry(cat, item.id);
	const currentIdx = entry ? validStatuses.indexOf(entry.status as CollectionStatus) : -1;
	const nextIdx = currentIdx + 1;

	if (nextIdx >= validStatuses.length) {
		await collectionsApi.remove(villageId.value, cat, item.id);
		collectionStore.removeEntry(villageId.value, cat, item.id);
		return;
	}

	const newEntry = await collectionsApi.set(villageId.value, {
		category: cat,
		itemId: item.id,
		status: validStatuses[nextIdx],
	});
	collectionStore.upsertEntry(newEntry);
}

function getStatusLabel(item: GameItem): string | null {
	const entry = storeGetEntry(item.category as ItemCategory, item.id);
	if (!entry?.status) return null;
	return STATUS_LABELS[entry.status as CollectionStatus] ?? entry.status;
}

function clothingVariation(item: GameItem): string | null {
	if (item.category !== "clothing") return null;
	return (item.data as Record<string, unknown> | null)?.variation_name as string | null ?? null;
}

function isWishlisted(item: GameItem): boolean {
	const entry = storeGetEntry(item.category as ItemCategory, item.id);
	return entry?.wishlisted ?? false;
}

const isAchievementCategory = computed(() => category.value === "achievement");

function getAchievementTier(item: GameItem): number {
	const entry = storeGetEntry("achievement", item.id);
	if (!entry?.metadata) return 0;
	return (entry.metadata as any).tier ?? 0;
}

function getAchievementNumTiers(item: GameItem): number {
	return (item.data as any)?.num_tiers ?? 0;
}

function getAchievementCompletedTiers(item: GameItem): number[] | undefined {
	const entry = storeGetEntry("achievement", item.id);
	if (!entry?.metadata) return undefined;
	const ct = (entry.metadata as any).completedTiers;
	return Array.isArray(ct) ? ct : undefined;
}
</script>

<template>
  <div class="collection">
    <!-- 404 -->
    <div v-if="notFound" class="placeholder">
      <h2>Village not found</h2>
      <p>This village doesn't exist or may have been deleted.</p>
      <RouterLink to="/dashboard" class="btn-back">Back to Dashboard</RouterLink>
    </div>

    <!-- 403 -->
    <div v-else-if="accessDenied" class="placeholder">
      <h2>Collection is private</h2>
      <p>This user's collection is not publicly visible.</p>
      <RouterLink to="/dashboard" class="btn-back">Back to Dashboard</RouterLink>
    </div>

    <template v-else-if="!notFound && !accessDenied">
    <!-- Breadcrumb: clickable chain from Collection root down to the
         current node. Non-root nodes always render at least two crumbs
         so the user sees where they are + one level up. -->
    <nav v-if="!isRootNode" class="breadcrumb" aria-label="Breadcrumb">
      <template v-for="(crumb, i) in breadcrumb" :key="crumb.id">
        <RouterLink v-if="i < breadcrumb.length - 1" :to="hrefForNode(crumb)" class="breadcrumb-link">
          {{ crumb.label }}
        </RouterLink>
        <span v-else class="breadcrumb-current">{{ crumb.label }}</span>
        <span v-if="i < breadcrumb.length - 1" class="breadcrumb-sep">/</span>
      </template>
    </nav>

    <div class="collection-header">
      <CollectionVillageSwitcher
        v-if="villageId"
        :village-id="villageId"
        :flag-pattern="villageFlagPattern"
        :village-name="villageName"
        @switch="switchVillage"
      />
      <div>
        <h1 class="page-title">
          <RouterLink v-if="villageName" :to="`/v/${villageId}`" class="village-name-link">{{ villageName }}'s</RouterLink>
          {{ label }}
        </h1>
        <p class="subtitle" v-if="storeLoaded">
          <template v-if="isFiltered">
            <strong>{{ displayItems.length.toLocaleString() }} matching</strong>
            <span class="subtitle-sep">·</span>
          </template>
          {{ collectedCount.toLocaleString() }} / {{ totalItems.toLocaleString() }} collected
        </p>
      </div>
    </div>

    <!-- Child tile grid — renders whenever the current node has
         children, which means root and every intermediate branch. Each
         tile navigates one level deeper into the tree. When a filter is
         active, tiles with zero matching items are hidden. -->
    <div v-if="visibleChildren.length > 0" class="category-tiles">
      <CategoryTile
        v-for="child in visibleChildren"
        :key="child.id"
        :node="child"
        :count="childCounts[child.id]"
        @click="navigateToNode(child)"
      />
    </div>

    <!-- Controls -->
    <div class="collection-controls">
      <SearchInput v-model="searchQuery" placeholder="Search by name..." />

      <div class="control-buttons">
        <!-- Tag filters toggle -->
        <button
          class="control-btn"
          :class="{ active: filtersVisible || activeFilterCount > 0 }"
          title="Toggle filters"
          @click="filtersVisible = !filtersVisible"
        >
          <Filter :size="16" />
          <span v-if="activeFilterCount > 0" class="filter-badge">{{ activeFilterCount }}</span>
        </button>

        <!-- Sort mode -->
        <button
          class="control-btn"
          :title="sortMode === 'alpha' ? 'Alphabetical order' : 'Game order'"
          @click="sortMode = sortMode === 'alpha' ? 'game' : 'alpha'"
        >
          <ArrowUpAZ v-if="sortMode === 'alpha'" :size="16" />
          <Hash v-else :size="16" />
        </button>

        <!-- View mode -->
        <button
          class="control-btn"
          :title="viewMode === 'grid' ? 'Card view' : 'Table view'"
          @click="viewMode = viewMode === 'grid' ? 'table' : 'grid'"
        >
          <LayoutGrid v-if="viewMode === 'grid'" :size="16" />
          <List v-else :size="16" />
        </button>
      </div>
    </div>

    <!-- Content area: filter sidebar + item list -->
    <div class="collection-content" :class="{ 'has-filters': filtersVisible }">
      <!-- Tag filter panel — inline on narrow, sidebar on wide -->
      <aside v-if="filtersVisible" class="filter-sidebar">
        <TagFilterPanel
          :index="itemStore.searchIndex"
          :categories="nodeCategories"
          :candidate-ids="preTtagCandidateIds"
          :filters="tagFilters"
          :statuses="statuses"
          :status-filter="statusFilter"
          :hide-completed="hideCompleted"
          :search-query="searchQuery"
          @update:filters="tagFilters = $event"
          @update:status-filter="statusFilter = $event"
          @update:hide-completed="hideCompleted = $event"
          @clear="clearAllFilters"
        />
      </aside>

      <div class="collection-items">
    <!-- Loading -->
    <div v-if="loading" class="placeholder">Loading...</div>

    <!-- Empty results -->
    <div v-else-if="displayItems.length === 0" class="placeholder">
      <template v-if="searchQuery">No items matching "{{ searchQuery }}"</template>
      <template v-else-if="hideCompleted">All items completed!</template>
      <template v-else>No items in this category yet.</template>
    </div>

    <!-- Grid view (virtualized) -->
    <VirtualGrid
      v-else-if="viewMode === 'grid'"
      :items="displayItems"
      :item-height="isAchievementCategory ? 130 : 150"
      :min-item-width="isAchievementCategory ? 250 : 150"
      :max-columns="isAchievementCategory ? 3 : 5"
      :buffer="5"
      class="virtual-grid-wrapper"
    >
      <template #default="{ item }: { item: GameItem }">
        <!-- Achievement card -->
        <div
          v-if="isAchievementCategory"
          class="achievement-card card-hover"
          :class="{ completed: storeIsCollected(item.category as ItemCategory, item.id) }"
          @click="openDetail(item)"
        >
          <div class="ach-card-header">
            <span class="ach-card-name">{{ formatName(item.name) }}</span>
            <span class="ach-card-progress" :class="{ missing: getAchievementTier(item) === 0 }">
              {{ getAchievementTier(item) > 0 ? `${getAchievementTier(item)} / ${getAchievementNumTiers(item)}` : 'Not started' }}
            </span>
          </div>
          <div class="ach-card-stamps">
            <AchievementTierDots
              :num-tiers="getAchievementNumTiers(item)"
              :current-tier="getAchievementTier(item)"
              :completed-tiers="getAchievementCompletedTiers(item)"
              :large="true"
            />
          </div>
          <Heart v-if="isWishlisted(item)" :size="14" class="wishlist-heart" />
        </div>

        <!-- Normal item card -->
        <div
          v-else
          class="item-card card-hover"
          :class="{
            collected: storeIsCollected(category, item.id),
            'available-now': isAvailableNow(item),
          }"
          @click="openDetail(item)"
        >
          <StatusCheckbox
            :category="item.category as ItemCategory"
            :status="storeGetEntry(item.category as ItemCategory, item.id)?.status as CollectionStatus | undefined"
            :readonly="!isOwner"
            @cycle="cycleStatus(item)"
          />
          <AchievementTierDots
            v-if="item.category === 'achievement'"
            class="item-card-icon"
            :num-tiers="getAchievementNumTiers(item)"
            :current-tier="getAchievementTier(item)"
            :completed-tiers="getAchievementCompletedTiers(item)"
          />
          <ItemImage
            v-else-if="itemImageUrl(item)"
            :item="item"
            :alt="item.name"
            img-class="item-card-icon"
          />
          <div class="item-card-text">
            <span class="item-card-name">{{ formatName(item.name) }}</span>
            <span v-if="clothingVariation(item)" class="item-card-variant">{{ clothingVariation(item) }}</span>
            <span v-if="item.category === 'achievement'" class="item-card-status" :class="{ missing: getAchievementTier(item) === 0 }">
              {{ getAchievementTier(item) > 0 ? `${getAchievementTier(item)} / ${getAchievementNumTiers(item)} tiers` : 'Not started' }}
            </span>
            <span v-else class="item-card-status" :class="{ missing: !getStatusLabel(item) }">{{ getStatusLabel(item) ?? 'Missing' }}</span>
          </div>
          <span v-if="isAvailableNow(item)" class="available-badge" title="Available now">Now</span>
          <Heart v-if="isWishlisted(item)" :size="14" class="wishlist-heart" />
        </div>
      </template>
    </VirtualGrid>

    <!-- Table view (virtualized) -->
    <div v-else class="item-table">
      <div class="table-header">
        <span class="th-check"></span>
        <span class="th-icon"></span>
        <span class="th-name">Name</span>
        <span class="th-status">Status</span>
        <span v-if="isCritter" class="th-available">Available</span>
      </div>
      <VirtualList
        :items="displayItems"
        :item-height="40"
      >
        <template #default="{ item }: { item: GameItem }">
          <div
            class="table-row"
            :class="{ collected: storeIsCollected(item.category as ItemCategory, item.id) }"
            @click="openDetail(item)"
          >
            <span class="td-check">
              <AchievementTierDots
                v-if="item.category === 'achievement'"
                :num-tiers="getAchievementNumTiers(item)"
                :current-tier="getAchievementTier(item)"
                :completed-tiers="getAchievementCompletedTiers(item)"
              />
              <StatusCheckbox
                v-else
                :category="item.category as ItemCategory"
                :status="storeGetEntry(item.category as ItemCategory, item.id)?.status as CollectionStatus | undefined"
                :readonly="!isOwner"
                @cycle="cycleStatus(item)"
              />
            </span>
            <span class="td-icon">
              <ItemImage v-if="itemImageUrl(item)" :item="item" :alt="item.name" img-class="td-icon-img" />
            </span>
            <span class="td-name">{{ formatName(item.name) }}<span v-if="clothingVariation(item)" class="td-variant"> — {{ clothingVariation(item) }}</span></span>
            <span class="td-status">
              <template v-if="item.category === 'achievement'">
                {{ getAchievementTier(item) > 0 ? `${getAchievementTier(item)} / ${getAchievementNumTiers(item)}` : '—' }}
              </template>
              <template v-else>{{ getStatusLabel(item) ?? '—' }}</template>
            </span>
            <span v-if="isCritter" class="td-available">
              <span v-if="isAvailableNow(item)" class="available-badge">Now</span>
            </span>
          </div>
        </template>
      </VirtualList>
    </div>

      </div><!-- /.collection-items -->
    </div><!-- /.collection-content -->

    <!-- Detail modal is mounted globally in App.vue via useItemDetailStore. -->
    </template>
  </div>
</template>

<style scoped>

.btn-back {
  display: inline-block;
  padding: var(--space-3) var(--space-6);
  background: var(--accent-primary);
  color: white;
  font-weight: var(--weight-medium);
  font-size: var(--text-base);
  border-radius: var(--radius-blob-subtle);
  text-decoration: none;
}

.village-name-link {
  color: var(--accent-primary);
  text-decoration: none;
}

.village-name-link:hover {
  text-decoration: underline;
}

.subtitle {
  color: var(--accent-text-muted);
  margin: var(--space-1) 0 0;
  font-weight: var(--weight-normal);
}

.subtitle strong {
  color: var(--accent-primary);
  font-weight: var(--weight-semibold);
}

.subtitle-sep {
  margin: 0 var(--space-2);
  color: var(--accent-text-muted);
  opacity: 0.6;
}

/* Breadcrumb: ancestor chain for non-root views. Renders only when
 * the user has drilled past the root so fresh /collection visits
 * aren't weighed down with a single "Collection" crumb. */
.breadcrumb {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-4);
  font-size: var(--text-sm);
}

.breadcrumb-link {
  color: var(--accent-primary);
  text-decoration: none;
  font-weight: var(--weight-medium);
}

.breadcrumb-link:hover {
  text-decoration: underline;
}

.breadcrumb-current {
  color: var(--accent-text);
  font-weight: var(--weight-semibold);
}

.breadcrumb-sep {
  color: var(--accent-text-muted);
  opacity: 0.6;
}

/* Child navigation tile grid. Auto-fills at ~16rem per column so the
 * count adjusts to the modal width without breaking the layout. */
.category-tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  gap: var(--space-4);
  margin-bottom: var(--space-7);
}

.collection-header {
  display: flex;
  align-items: center;
  gap: var(--space-6);
  margin-bottom: var(--space-7);
}

/* Controls */

.collection-controls {
  display: flex;
  gap: var(--space-5);
  align-items: center;
  margin-bottom: var(--space-7);
  flex-wrap: wrap;
}

.control-buttons {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}

.control-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border: none;
  background: var(--accent-surface);
  color: var(--accent-text-muted);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: color 0.15s, background 0.15s;
}

.control-btn:hover, .control-btn.active {
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
}

.control-btn {
  position: relative;
}

.filter-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  font-size: 0.55rem;
  font-weight: var(--weight-bold);
  color: white;
  background: var(--accent-primary);
  border-radius: var(--radius-full);
  min-width: 0.9rem;
  height: 0.9rem;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 2px;
  line-height: 1;
}

.control-select {
  padding: var(--space-2) var(--space-3);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 15%, transparent);
  border-radius: var(--radius-sm);
  background: var(--accent-surface);
  color: var(--accent-text);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  outline: none;
  cursor: pointer;
}

/* Filter sidebar + content layout */

.collection-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.filter-sidebar {
  background: var(--accent-surface);
  border-radius: var(--radius-md);
  padding: var(--space-5);
}

.collection-items {
  flex: 1;
  min-width: 0;
}

@media (min-width: 960px) {
  .collection-content.has-filters {
    flex-direction: row;
  }

  .collection-content.has-filters .filter-sidebar {
    width: 16rem;
    flex-shrink: 0;
    position: sticky;
    top: var(--space-4);
    align-self: flex-start;
    max-height: calc(100vh - var(--space-8));
    overflow-y: auto;
  }
}

/* Achievement cards */

.achievement-card {
  display: flex;
  flex-direction: column;
  background: var(--accent-surface);
  border-radius: var(--radius-blob-subtle);
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
  position: relative;
  height: 100%;
  box-sizing: border-box;
  overflow: hidden;
}


.achievement-card.completed {
  background: color-mix(in srgb, var(--accent-primary) 8%, var(--accent-surface));
}

.ach-card-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5) var(--space-2);
  border-bottom: 1px solid color-mix(in srgb, var(--accent-primary) 10%, transparent);
}

.ach-card-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  color: var(--accent-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}

.ach-card-progress {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-primary);
  flex-shrink: 0;
}

.ach-card-progress.missing {
  color: var(--accent-text-muted);
  opacity: 0.5;
}

.ach-card-stamps {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: var(--space-3) var(--space-5);
}

/* Grid view */


.item-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: var(--space-2);
  padding: 1.2rem var(--space-4) var(--space-5);
  background: var(--accent-surface);
  border-radius: var(--radius-blob-xs);
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
  position: relative;
  height: 100%;
  box-sizing: border-box;
}


.item-card:not(.collected) {
  opacity: 0.6;
}

.item-card:not(.collected):hover {
  opacity: 1;
}

.item-card-icon,
:deep(.item-card-icon) {
  width: 3.5rem;
  height: 3.5rem;
  object-fit: contain;
  flex-shrink: 0;
}

.item-card-text {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
}

.item-card-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  white-space: normal;
  line-height: 1.3;
  max-width: 100%;
}

.item-card-variant {
  font-size: var(--text-2xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
}

.item-card-status {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-primary);
}

.item-card-status.missing {
  color: var(--accent-text-muted);
  opacity: 0.4;
}

.item-card > :deep(.status-checkbox) {
  position: absolute;
  top: 0.3rem;
  left: 0.3rem;
}

.wishlist-heart {
  position: absolute;
  top: -0.2rem;
  right: -0.15rem;
  color: var(--color-rose-400);
  fill: var(--color-rose-400);
  transform: rotate(15deg);
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.1));
}

.available-badge {
  position: absolute;
  top: 0.3rem;
  right: 0.3rem;
  font-size: 0.55rem;
  font-weight: var(--weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  padding: 0.1rem var(--space-1);
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}

/* Table view */

.item-table {
  width: 100%;
}

.table-header,
.table-row {
  display: grid;
  grid-template-columns: 2.5rem 2.5rem 1fr 6rem;
  align-items: center;
}

.table-header {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-text-muted);
  padding: var(--space-2) var(--space-3);
  margin-bottom: var(--space-1);
}

.table-row {
  cursor: pointer;
  transition: background 0.15s;
  padding: var(--space-2) var(--space-3);
  background: var(--accent-surface);
  border-radius: var(--radius-sm);
}

.table-row:hover {
  background: color-mix(in srgb, var(--accent-primary) 4%, transparent);
}

.table-row.collected {
  opacity: 0.6;
}

.table-row.collected:hover {
  opacity: 1;
}

.table-row > span {
  font-size: var(--text-base);
  font-weight: var(--weight-normal);
  color: var(--accent-text);
}

.td-icon img {
  width: 1.5rem;
  height: 1.5rem;
  object-fit: contain;
}

/* Primary image class inside ItemImage (scoped CSS doesn't reach through
 * the child component to a bare `img` tag, so we style the class the
 * parent explicitly passes in). */
.td-icon :deep(.td-icon-img) {
  width: 1.5rem;
  height: 1.5rem;
  object-fit: contain;
}

.td-variant {
  color: var(--accent-text-muted);
  font-weight: var(--weight-normal);
}

.td-status {
  font-size: var(--text-sm);
  color: var(--accent-primary);
}
</style>
