<script setup lang="ts">
import { CATEGORY_LABELS } from "@shared/constants";
import { itemImageUrl } from "@shared/item-image";
import {
	extractTextQuery,
	hasTagClauses,
	parseQuery,
	search as runClientSearch,
} from "@shared/item-search";
import type { GameItem, ItemCategory } from "@shared/types";
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import ItemImage from "@/components/collection/ItemImage.vue";
import SearchInput from "@/components/ui/SearchInput.vue";
import { useItemName } from "@/composables/useItemName";
import { usePageTitle } from "@/composables/usePageTitle";
import { type SearchResponse, search as searchApi } from "@/lib/api";
import { useItemDetailStore } from "@/stores/itemDetail";
import { useItemStore } from "@/stores/items";

/**
* Full search results page. Hydrates `q` from the URL so results are
* shareable/back-navigable, queries the unified /search endpoint with higher
* limits, and renders each section as its own scrollable block. Clicking an
* item opens the global detail modal; villages and friends navigate as usual.
*/

const route = useRoute();
const router = useRouter();
const itemDetail = useItemDetailStore();
const itemStore = useItemStore();
const { formatName } = useItemName(ref(null));

const query = ref(String(route.query.q ?? ""));
const inputQuery = ref(query.value);
const results = ref<SearchResponse>({});
const loading = ref(false);
const error = ref<string | null>(null);

usePageTitle(() => (query.value ? `Search: ${query.value}` : "Search"));

let activeAbort: AbortController | null = null;

const ITEM_LIMIT = 60;

/** Full static catalog warm-up, same as GlobalSearch. One session-scoped
 *  promise so back-navigation to /search?q=... doesn't re-fetch. */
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

async function runSearch() {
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
	error.value = null;

	// Same fan-out as GlobalSearch. Any tag operator in the query means
	// the user is item-searching, so we skip the server call entirely —
	// villages and friends don't carry tags and the server would just
	// return zero for a query like `color:red` anyway.
	const parsed = parseQuery(raw);
	const textOnly = extractTextQuery(parsed);
	const shouldQueryServer = !hasTagClauses(parsed) && textOnly.length >= 2;

	try {
		const [serverRes] = await Promise.all([
			shouldQueryServer
				? searchApi.query(textOnly, {
						include: ["villages", "friends"],
						villageLimit: 30,
						friendLimit: 30,
						signal: controller.signal,
					})
				: Promise.resolve({ villages: [], friends: [] }),
			ensureCatalog(),
		]);
		if (controller.signal.aborted) return;

		const itemIds = parsed.empty
			? []
			: runClientSearch(itemStore.searchIndex, parsed, { limit: ITEM_LIMIT });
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
	} catch (err: any) {
		if (err?.name === "AbortError") return;
		error.value = err.message ?? "Search failed";
		results.value = {};
	} finally {
		if (activeAbort === controller) activeAbort = null;
		loading.value = false;
	}
}

// Re-run whenever the URL query changes (back/forward, external nav).
watch(
() => route.query.q,
(next) => {
	const q = String(next ?? "");
	query.value = q;
	inputQuery.value = q;
	runSearch();
},
{ immediate: true },
);

function submitQuery() {
	const q = inputQuery.value.trim();
	if (q.length < 2) return;
	router.replace({ name: "search", query: { q } });
}

// If the user clears the input via SearchInput's X button, reset the URL too
// so back-navigation behaves consistently. Plain typing doesn't trip this —
// only the transition from "had a value" → "empty".
watch(inputQuery, (next, prev) => {
	if (prev && !next) {
		router.replace({ name: "search", query: {} });
		results.value = {};
	}
});

function openItem(item: GameItem) {
	itemDetail.open(item);
}

function goVillage(villageId: string) {
	router.push(`/v/${villageId}`);
}

function goFriend(slug: string | null, id: string) {
	if (slug) router.push(`/u/${slug}`);
	else router.push(`/friends?focus=${id}`);
}

const hasAny = computed(
() =>
(results.value.items?.length ?? 0) +
(results.value.villages?.length ?? 0) +
(results.value.friends?.length ?? 0) >
0,
)
</script>

<template>
	<div class="search-page">
		<h1 class="page-title">Search</h1>

		<form class="search-form" @submit.prevent="submitQuery">
			<SearchInput
			v-model="inputQuery"
			placeholder="Search items, villages, friends…"
			:autofocus="true"
			class="search-input-large"
			/>
		</form>

		<p v-if="query.trim().length < 2" class="placeholder">
			Type at least 2 characters and press Enter.
		</p>
		<p v-else-if="loading && !hasAny" class="placeholder">Searching…</p>
		<p v-else-if="error" class="placeholder error">{{ error }}</p>
		<p v-else-if="!hasAny" class="placeholder">No results for "{{ query }}".</p>

		<template v-else>
			<section v-if="results.items?.length" class="result-section">
				<h2 class="subsection-title">Items <span class="count">({{ results.items.length }})</span></h2>
				<div class="item-grid">
					<button
					v-for="item in results.items"
					:key="item.id"
					type="button"
					class="item-card card-hover"
					@click="openItem(item)"
					>
					<ItemImage
					v-if="itemImageUrl(item)"
					:item="item"
					:alt="item.name"
					img-class="item-card-icon"
					/>
					<div class="item-card-text">
						<span class="item-card-name">{{ formatName(item.name) }}</span>
						<span class="item-card-cat text-meta">{{ CATEGORY_LABELS[item.category as ItemCategory] ?? item.category }}</span>
					</div>
				</button>
			</div>
		</section>

		<section v-if="results.villages?.length" class="result-section">
			<h2 class="subsection-title">Villages <span class="count">({{ results.villages.length }})</span></h2>
			<div class="row-list">
				<button
				v-for="v in results.villages"
				:key="v.id"
				type="button"
				class="row-card"
				@click="goVillage(v.id)"
				>
				<img v-if="v.ownerImage" :src="v.ownerImage" :alt="v.ownerName" class="row-avatar" />
				<div class="row-text">
					<span class="row-name">{{ v.name }}</span>
					<span class="row-meta text-meta">{{ v.owned ? 'Your village' : v.ownerName }}</span>
				</div>
			</button>
		</div>
	</section>

	<section v-if="results.friends?.length" class="result-section">
		<h2 class="subsection-title">Friends <span class="count">({{ results.friends.length }})</span></h2>
		<div class="row-list">
			<button
			v-for="f in results.friends"
			:key="f.id"
			type="button"
			class="row-card"
			@click="goFriend(f.shareSlug, f.id)"
			>
			<img v-if="f.image" :src="f.image" :alt="f.name" class="row-avatar" />
			<div class="row-text">
				<span class="row-name">{{ f.name }}</span>
				<span class="row-meta text-meta">Friend</span>
			</div>
		</button>
	</div>
</section>
</template>
</div>
</template>

<style scoped>
.search-page h1 {
	margin-bottom: var(--space-6);
}

.search-form {
	margin-bottom: var(--space-8);
}

/* Larger variant for the dedicated search page — SearchInput's defaults are
tuned for in-page filter bars; here we want the input to feel like a
headline control. */
.search-input-large {
	max-width: 36rem;
}

.search-input-large :deep(.search-input-field) {
	font-size: var(--text-lg);
	padding: var(--space-4) 0;
}

/* Search page uses a slightly less tall placeholder than the default. */
.placeholder {
	padding: var(--space-10) var(--space-9);
}

.placeholder.error {
	color: var(--color-rose-500);
}

.result-section {
	margin-bottom: var(--space-9);
}


.count {
	color: var(--accent-text-muted);
	font-weight: var(--weight-normal);
	font-size: var(--text-base);
}

.item-grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
	gap: var(--space-3);
}

.item-card {
	display: flex;
	align-items: center;
	gap: var(--space-4);
	padding: var(--space-4) var(--space-5);
	background: var(--accent-surface);
	border: none;
	border-radius: 0.6rem 0.8rem 0.7rem 0.9rem / 0.8rem 0.6rem 0.9rem 0.7rem;
	cursor: pointer;
	text-align: left;
	font-family: var(--font-sans);
	transition: background 0.15s, transform 0.1s;
}


.item-card-icon,
:deep(.item-card-icon) {
	width: 2.5rem;
	height: 2.5rem;
	object-fit: contain;
	flex-shrink: 0;
}

.item-card-text {
	display: flex;
	flex-direction: column;
	min-width: 0;
	flex: 1;
}

.item-card-name {
	font-size: var(--text-base);
	font-weight: var(--weight-medium);
	color: var(--accent-text);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}


.row-list {
	display: flex;
	flex-direction: column;
	gap: var(--space-2);
}

.row-card {
	display: flex;
	align-items: center;
	gap: var(--space-5);
	padding: var(--space-4) var(--space-5);
	background: var(--accent-surface);
	border: none;
	border-radius: var(--radius-blob-subtle);
	cursor: pointer;
	text-align: left;
	font-family: var(--font-sans);
	transition: background 0.15s;
}

.row-card:hover {
	background: color-mix(in srgb, var(--accent-primary) 8%, var(--accent-surface));
}

.row-avatar {
	width: 2.25rem;
	height: 2.25rem;
	border-radius: var(--radius-full);
	object-fit: cover;
	flex-shrink: 0;
}

.row-text {
	display: flex;
	flex-direction: column;
	min-width: 0;
}

.row-name {
	font-size: var(--text-md);
	font-weight: var(--weight-medium);
	color: var(--accent-text);
}

</style>
