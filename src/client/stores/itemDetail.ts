import type { GameItem } from "@shared/types";
import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useItemStore } from "./items";

/** Global item detail modal state, backed by the URL's `?item=<id>` query.
 *
 *  The query param is the single source of truth: opening a detail card
 *  pushes a new history entry, drilling into a related item pushes another,
 *  and the browser back button pops the stack naturally. Closing uses
 *  `router.go(-n)` to pop all entries we pushed in one step, so Back after
 *  a close doesn't re-open the dismissed modal(s).
 *
 *  The store resolves the target item through the `items` store cache,
 *  falling back to a batch fetch for deep links / uncached drill-downs.
 *  The fetched result is memoized here so revisits are instant even if the
 *  itemStore evicts it. */
export const useItemDetailStore = defineStore("itemDetail", () => {
	const route = useRoute();
	const router = useRouter();
	const itemStore = useItemStore();

	/** History position of the entry immediately *before* our first push.
	 *  Captured on the opening push so close() can unwind back to it via
	 *  `router.go(-n)` regardless of how many drill-down pushes occurred.
	 *  Null when we haven't pushed (deep link or already unwound), in which
	 *  case close() falls back to a replace. */
	let baseHistoryPosition: number | null = null;

	function currentHistoryPosition(): number {
		// vue-router tracks this on history.state; fall back to 0 if a custom
		// history implementation (or SSR) doesn't expose it.
		const pos = (history.state as { position?: unknown } | null)?.position;
		return typeof pos === "number" ? pos : 0;
	}

	/** Local cache of items seen by this store. Lets us keep showing the
	 *  previous item during a drill-down's fetch latency, and guarantees
	 *  we always have the header/status data available once loaded.
	 *
	 *  Capped with LRU eviction so a long session of drill-downs can't grow
	 *  the cache without bound — the itemStore remains the primary cache and
	 *  can re-hydrate anything we evict. */
	const RESOLVED_CACHE_MAX = 64;
	const resolvedItems = ref<Map<string, GameItem>>(new Map());

	function rememberResolved(next: GameItem) {
		// Re-insert to move to MRU end.
		if (resolvedItems.value.has(next.id)) resolvedItems.value.delete(next.id);
		resolvedItems.value.set(next.id, next);
		while (resolvedItems.value.size > RESOLVED_CACHE_MAX) {
			const oldest = resolvedItems.value.keys().next().value;
			if (oldest === undefined) break;
			resolvedItems.value.delete(oldest);
		}
	}

	/** Village context hint — used by the modal's status section. Not
	 *  encoded in the URL; a shared link shows the modal without any
	 *  particular village highlighted. */
	const contextVillageId = ref<string | null>(null);

	const currentId = computed(() => {
		const q = route.query.item;
		return typeof q === "string" ? q : null;
	});

	const item = computed<GameItem | null>(() => {
		const id = currentId.value;
		if (!id) return null;
		return resolvedItems.value.get(id) ?? itemStore.getItem(id) ?? null;
	});

	// Only treat the modal as open once we've actually resolved the target
	// item. When the user opens a deep link (`?item=...` on page load), we
	// briefly show the underlying page instead of a blank modal while the
	// fetch completes, then pop the modal open when the data arrives.
	const isOpen = computed(() => item.value !== null);
	const isAchievement = computed(() => item.value?.category === "achievement");

	// Lazy-resolve items that appeared in the URL but aren't in any cache
	// yet (e.g. a deep link, or a drill-down to an item whose category
	// hasn't been browsed). `fetchItemsByIds` already dedupes in-flight
	// requests at the store level.
	watch(
		currentId,
		async (id) => {
			if (!id) return;
			if (resolvedItems.value.has(id)) return;
			const cached = itemStore.getItem(id);
			if (cached) {
				rememberResolved(cached);
				return;
			}
			const fetched = await itemStore.fetchItemsByIds([id]);
			// Drop stale responses: if the user has drilled further while this
			// fetch was in flight, currentId no longer matches and we shouldn't
			// prime the cache with a no-longer-visible item.
			if (currentId.value !== id) return;
			const hit = fetched[0];
			if (hit) rememberResolved(hit);
		},
		{ immediate: true },
	);

	/** Build a new query object with the modal's `item` set and any stale
	 *  `tab` dropped. Dropping `tab` matters on drill-downs: the previous
	 *  item's selected tab won't exist on the new item's category, so we
	 *  want the shell's default instead of a broken state. */
	function pushItemQuery(id: string) {
		// Capture the pre-push position the first time we open, so close()
		// can unwind all of our pushes (including drill-downs) in one go.
		if (baseHistoryPosition === null) {
			baseHistoryPosition = currentHistoryPosition();
		}
		const q = { ...route.query };
		delete q.tab;
		q.item = id;
		router.push({ query: q });
	}

	// Reset our base position whenever the URL's `item` param disappears
	// through any path other than our close() (e.g. user pressed Back until
	// it cleared, or navigated to a different route). Without this, a later
	// open would try to unwind to a stale position.
	watch(currentId, (id) => {
		if (!id) baseHistoryPosition = null;
	});

	function open(next: GameItem, options?: { contextVillageId?: string | null }) {
		contextVillageId.value = options?.contextVillageId ?? null;
		rememberResolved(next);
		pushItemQuery(next.id);
	}

	/** Drill-down entry point for cross-item links. Pushes the query
	 *  immediately so the URL reflects the click, then the `currentId`
	 *  watcher handles the fetch if we don't already have the item. */
	function openById(id: string) {
		pushItemQuery(id);
	}

	function close() {
		contextVillageId.value = null;
		if (baseHistoryPosition !== null) {
			const delta = currentHistoryPosition() - baseHistoryPosition;
			baseHistoryPosition = null;
			if (delta > 0) {
				router.go(-delta);
				return;
			}
		}
		// Deep link (or history already unwound past our pushes): just
		// strip the modal query from the current entry.
		const q = { ...route.query };
		delete q.item;
		delete q.tab;
		router.replace({ query: q });
	}

	return {
		item,
		isOpen,
		contextVillageId,
		isAchievement,
		open,
		openById,
		close,
	};
});
