<script setup lang="ts">
import { STATUS_LABELS } from "@shared/constants";
import { itemImageUrl } from "@shared/item-image";
import type { CollectionStatus, ItemCategory } from "@shared/types";
import {
	listTagKindsForCategories,
	tagValueCounts,
	type ItemSearchIndex,
} from "@shared/item-search";
import { kindLabel as kindLabelFromSchema, kindMeta, valueLabel } from "@shared/tag-schema";
import { Check, ChevronDown, ChevronRight, Minus, X } from "lucide-vue-next";
import { computed, onMounted, ref, watch } from "vue";
import { getActiveEvents } from "@/lib/events";
import { useItemStore } from "@/stores/items";
import { useVillageStore } from "@/stores/village";

export interface TagFilter {
	kind: string;
	value: string;
	negated: boolean;
}

const props = defineProps<{
	index: ItemSearchIndex;
	categories: ItemCategory[];
	candidateIds: Set<string>;
	filters: TagFilter[];
	statuses: CollectionStatus[];
	statusFilter: CollectionStatus | "wishlisted" | "";
	hideCompleted: boolean;
	searchQuery: string;
}>();

const emit = defineEmits<{
	"update:filters": [filters: TagFilter[]];
	"update:statusFilter": [value: CollectionStatus | "wishlisted" | ""];
	"update:hideCompleted": [value: boolean];
	clear: [];
}>();

const villageStore = useVillageStore();

const itemStore = useItemStore();

/** Tag kinds whose values are item IDs; rendered with the linked item's
 *  name + icon. No such kinds exist today — left as a Map so future
 *  schema additions (e.g. a `villager_link` back-reference on bromides)
 *  can slot in by updating this map and the schema. */
const ITEM_REF_KINDS = new Map<string, ItemCategory>();

onMounted(() => {
	for (const cat of ITEM_REF_KINDS.values()) {
		itemStore.fetchCategory(cat);
	}
});

interface TriStateConfig {
	kind: string;
	value: string;
	label: string;
	indeterminateTooltip: string;
	includeTooltip: string;
	excludeTooltip: string;
}

function kindLabel(kind: string): string {
	return kindLabelFromSchema(kind);
}

/** Reverse lookup: lowercased item ID → original item. Built lazily
 *  from the search index so item-ref tag values (which are stored
 *  lowercased) can resolve back to their items in O(1). */
const itemByLowerId = computed(() => {
	const map = new Map<string, { name: string; image: string | null }>();
	for (const [id, item] of props.index.items) {
		map.set(id.toLowerCase(), { name: item.name, image: itemImageUrl(item) });
	}
	return map;
});

function resolveItemRef(kind: string, value: string): { name: string; image: string | null } | null {
	if (!ITEM_REF_KINDS.has(kind)) return null;
	return itemByLowerId.value.get(value) ?? null;
}

function isItemRefKind(kind: string): boolean {
	return ITEM_REF_KINDS.has(kind);
}

function pillLabel(kind: string, value: string): string {
	const ref = resolveItemRef(kind, value);
	if (ref) return ref.name;
	return valueLabel(kind, value);
}

function pillImage(kind: string, value: string): string | null {
	return resolveItemRef(kind, value)?.image ?? null;
}

/** Kinds actually present in the current candidate set, partitioned by
 *  how they should render. Tri-state kinds (boolean predicates like
 *  `has_fake`) are pulled out of the main list so they render as
 *  checkboxes above the pill groups. Hidden kinds (meta.hidden) are
 *  dropped entirely. */
const kindsInUse = computed(() =>
	listTagKindsForCategories(props.index, props.categories),
);

const activeTriStateFilters = computed<TriStateConfig[]>(() => {
	const out: TriStateConfig[] = [];
	for (const kind of kindsInUse.value) {
		const meta = kindMeta(kind);
		if (!meta.boolean) continue;
		out.push({
			kind,
			value: meta.boolean.trueValue,
			label: meta.boolean.label,
			indeterminateTooltip: meta.boolean.indeterminateTooltip,
			includeTooltip: meta.boolean.includeTooltip,
			excludeTooltip: meta.boolean.excludeTooltip,
		});
	}
	return out;
});

const availableKinds = computed(() =>
	kindsInUse.value.filter((k) => {
		const meta = kindMeta(k);
		return !meta.hidden && !meta.boolean;
	}),
);

function triStateTooltip(cfg: TriStateConfig): string {
	const state = getFilterState(cfg.kind, cfg.value);
	if (state === "include") return cfg.includeTooltip;
	if (state === "exclude") return cfg.excludeTooltip;
	return cfg.indeterminateTooltip;
}

const expandedKinds = ref<Set<string>>(new Set());
const kindSearches = ref<Record<string, string>>({});

/** Minimum number of values before showing the inline search box. */
const SEARCH_THRESHOLD = 20;

/** Item IDs belonging to the current category scope, regardless of
 *  search/status/tag filters. Pill lists are scoped to values that
 *  actually appear on items in this set so categories like Reactions
 *  don't drown users in irrelevant event/source values that only
 *  exist on items elsewhere in the index. */
const categoryItemIds = computed(() => {
	const catSet = new Set<string>(props.categories);
	const out = new Set<string>();
	for (const [id, cat] of props.index.categories) {
		if (catSet.has(cat)) out.add(id);
	}
	return out;
});

/** Per-kind map of values-in-scope → count against the category scope.
 *  Used both to decide which pills to render and, for the `event`
 *  kind, to restrict the "Active now" shortcut. */
function scopeCountsFor(kind: string): Map<string, number> {
	return tagValueCounts(props.index, kind, categoryItemIds.value);
}

function toggleKind(kind: string) {
	const next = new Set(expandedKinds.value);
	if (next.has(kind)) next.delete(kind);
	else next.add(kind);
	expandedKinds.value = next;
}

interface PillValue {
	value: string;
	label: string;
	count: number;
}

function valuesForKind(kind: string): PillValue[] {
	const counts = tagValueCounts(props.index, kind, props.candidateIds);
	const scopeValues = [...scopeCountsFor(kind).keys()];
	const isRef = ITEM_REF_KINDS.has(kind);

	let pills = scopeValues.map((v) => ({
		value: v,
		label: isRef ? (resolveItemRef(kind, v)?.name ?? v) : valueLabel(kind, v),
		count: counts.get(v) ?? 0,
	}));

	pills.sort((a, b) =>
		isRef ? a.label.localeCompare(b.label) : a.value.localeCompare(b.value),
	);

	// Apply inline search filter
	const query = (kindSearches.value[kind] ?? "").toLowerCase();
	if (query) {
		pills = pills.filter((p) => p.label.toLowerCase().includes(query));
	}

	return pills;
}

function showKindSearch(kind: string): boolean {
	return scopeCountsFor(kind).size >= SEARCH_THRESHOLD;
}

function getFilterState(kind: string, value: string): "include" | "exclude" | null {
	const f = props.filters.find((f) => f.kind === kind && f.value === value);
	if (!f) return null;
	return f.negated ? "exclude" : "include";
}

function cycleFilter(kind: string, value: string) {
	const state = getFilterState(kind, value);
	const without = props.filters.filter((f) => !(f.kind === kind && f.value === value));

	if (state === null) {
		// Off -> Include
		emit("update:filters", [...without, { kind, value, negated: false }]);
	} else if (state === "include") {
		// Include -> Exclude
		emit("update:filters", [...without, { kind, value, negated: true }]);
	} else {
		// Exclude -> Off
		emit("update:filters", without);
	}
}

function activeCountForKind(kind: string): number {
	return props.filters.filter((f) => f.kind === kind).length;
}

function clearAll() {
	emit("clear");
}

/** Event tag values that match currently active in-game events. */
const activeEventValues = computed(() => {
	const hemisphere = villageStore.villages[0]?.hemisphere ?? "north";
	const { current } = getActiveEvents(hemisphere);
	const activeNames = new Set(current.map((e) => e.name.toLowerCase()));
	// Also match by display name for grouped events
	for (const e of current) activeNames.add(e.displayName.toLowerCase());
	// Find event tag values that match any active event, scoped to
	// events that actually exist on items in the current category.
	const eventValues = [...scopeCountsFor("event").keys()];
	return eventValues.filter((v) => activeNames.has(v.toLowerCase()));
});

const hasActiveEvents = computed(() => activeEventValues.value.length > 0);

/** Whether all active event values are currently included in the filters. */
const activeEventsApplied = computed(() => {
	if (!hasActiveEvents.value) return false;
	return activeEventValues.value.every(
		(v) => getFilterState("event", v) === "include",
	);
});

function toggleActiveEvents() {
	if (activeEventsApplied.value) {
		// Remove all active event filters
		const activeSet = new Set(activeEventValues.value);
		emit("update:filters", props.filters.filter(
			(f) => !(f.kind === "event" && activeSet.has(f.value)),
		));
	} else {
		// Add active events (don't remove existing non-active event filters)
		const existing = new Set(props.filters.filter((f) => f.kind === "event").map((f) => f.value));
		const toAdd = activeEventValues.value
			.filter((v) => !existing.has(v))
			.map((v) => ({ kind: "event", value: v, negated: false }));
		emit("update:filters", [...props.filters, ...toAdd]);
	}
}

// Auto-expand kinds that have active filters
watch(
	() => props.filters,
	(filters) => {
		for (const f of filters) {
			expandedKinds.value.add(f.kind);
		}
	},
	{ immediate: true },
);
</script>

<template>
	<div class="tag-filter-panel">
		<div class="filter-panel-header">
			<span class="filter-panel-title">Filters</span>
			<button
				v-if="filters.length > 0 || statusFilter || hideCompleted || searchQuery"
				type="button"
				class="filter-clear-btn"
				@click="clearAll"
			>
				Clear all
			</button>
		</div>

		<!-- Collection status filters -->
		<div class="filter-kind">
			<span class="filter-kind-label filter-section-label">Collection</span>
			<div class="filter-values filter-values-top">
				<button
					v-for="s in statuses"
					:key="s"
					type="button"
					class="filter-pill"
					:class="{ include: statusFilter === s }"
					@click="emit('update:statusFilter', statusFilter === s ? '' : s)"
				>
					<span class="filter-pill-label">{{ STATUS_LABELS[s] }}</span>
				</button>
				<button
					type="button"
					class="filter-pill"
					:class="{ include: statusFilter === 'wishlisted' }"
					@click="emit('update:statusFilter', statusFilter === 'wishlisted' ? '' : 'wishlisted')"
				>
					<span class="filter-pill-label">Wishlisted</span>
				</button>
				<button
					type="button"
					class="filter-pill"
					:class="{ include: hideCompleted }"
					@click="emit('update:hideCompleted', !hideCompleted)"
				>
					<span class="filter-pill-label">Hide completed</span>
				</button>
			</div>
		</div>

		<!-- Tri-state checkbox filters: unset → include → exclude → unset.
		     Maps to toggling the single "true" tag value on the kind. -->
		<div v-if="activeTriStateFilters.length" class="filter-kind tristate-section">
			<div class="filter-values filter-values-top tristate-list">
				<button
					v-for="cfg in activeTriStateFilters"
					:key="cfg.kind"
					type="button"
					class="tristate-row"
					:title="triStateTooltip(cfg)"
					@click="cycleFilter(cfg.kind, cfg.value)"
				>
					<span
						class="tristate-box"
						:class="{
							include: getFilterState(cfg.kind, cfg.value) === 'include',
							exclude: getFilterState(cfg.kind, cfg.value) === 'exclude',
						}"
					>
						<Check v-if="getFilterState(cfg.kind, cfg.value) === 'include'" :size="12" />
						<X v-else-if="getFilterState(cfg.kind, cfg.value) === 'exclude'" :size="12" />
						<Minus v-else :size="12" />
					</span>
					<span class="tristate-label">{{ cfg.label }}</span>
				</button>
			</div>
		</div>

		<div v-for="kind in availableKinds" :key="kind" class="filter-kind">
			<button type="button" class="filter-kind-toggle" @click="toggleKind(kind)">
				<component :is="expandedKinds.has(kind) ? ChevronDown : ChevronRight" :size="12" />
				<span class="filter-kind-label">{{ kindLabel(kind) }}</span>
				<span v-if="activeCountForKind(kind) > 0" class="filter-kind-badge">
					{{ activeCountForKind(kind) }}
				</span>
			</button>

			<div v-if="expandedKinds.has(kind)" class="filter-kind-body">
				<div v-if="kind === 'event' && hasActiveEvents" class="filter-values" style="padding-bottom: var(--space-1);">
					<button
						type="button"
						class="filter-pill"
						:class="{ include: activeEventsApplied }"
						@click="toggleActiveEvents"
					>
						<span class="filter-pill-label">Active now</span>
					</button>
				</div>
				<input
					v-if="showKindSearch(kind)"
					v-model="kindSearches[kind]"
					type="search"
					class="filter-kind-search"
					:placeholder="`Filter ${kindLabel(kind).toLowerCase()}...`"
				/>
				<div class="filter-values">
					<button
						v-for="pill in valuesForKind(kind)"
						:key="pill.value"
						type="button"
						class="filter-pill"
						:class="{
							include: getFilterState(kind, pill.value) === 'include',
							exclude: getFilterState(kind, pill.value) === 'exclude',
						}"
						@click="cycleFilter(kind, pill.value)"
					>
						<img
							v-if="pillImage(kind, pill.value)"
							:src="pillImage(kind, pill.value)!"
							:alt="pill.label"
							class="filter-pill-icon"
							loading="lazy"
						/>
						<span class="filter-pill-label">{{ pill.label }}</span>
						<span v-if="pill.count > 0" class="filter-pill-count">{{ pill.count }}</span>
					</button>
				</div>
			</div>
		</div>

		<div v-if="availableKinds.length === 0" class="filter-empty">
			No filters available for this category.
		</div>
	</div>
</template>

<style scoped>
.tag-filter-panel {
	display: flex;
	flex-direction: column;
	gap: var(--space-2);
}

.filter-panel-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: var(--space-2);
}

.filter-panel-title {
	font-size: var(--text-sm);
	font-weight: var(--weight-bold);
	color: var(--accent-text);
}

.filter-clear-btn {
	background: none;
	border: none;
	padding: 0;
	font-family: var(--font-sans);
	font-size: var(--text-xs);
	font-weight: var(--weight-medium);
	color: var(--accent-primary);
	cursor: pointer;
}

.filter-clear-btn:hover {
	text-decoration: underline;
}

.filter-kind {
	display: flex;
	flex-direction: column;
}

.filter-kind-toggle {
	display: flex;
	align-items: center;
	gap: var(--space-2);
	background: none;
	border: none;
	padding: var(--space-1) 0;
	cursor: pointer;
	color: var(--accent-text);
	font-family: var(--font-sans);
}

.filter-kind-toggle:hover {
	color: var(--accent-primary);
}

.filter-kind-label {
	font-size: var(--text-xs);
	font-weight: var(--weight-bold);
	text-transform: uppercase;
	letter-spacing: 0.04em;
}

.filter-kind-badge {
	font-size: var(--text-2xs);
	font-weight: var(--weight-bold);
	color: white;
	background: var(--accent-primary);
	border-radius: var(--radius-full);
	min-width: 1.1rem;
	height: 1.1rem;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: 0 var(--space-1);
}

.filter-section-label {
	padding: var(--space-1) 0;
}

.filter-values-top {
	padding-left: var(--space-5);
}

.filter-kind-body {
	padding-left: var(--space-5);
}

.filter-kind-search {
	width: 100%;
	padding: var(--space-1) var(--space-3);
	margin-bottom: var(--space-2);
	border: 1.5px solid color-mix(in srgb, var(--accent-primary) 18%, transparent);
	border-radius: var(--radius-sm);
	background: var(--accent-bg);
	color: var(--accent-text);
	font-family: var(--font-sans);
	font-size: var(--text-2xs);
	outline: none;
	box-sizing: border-box;
}

.filter-kind-search:focus {
	border-color: var(--accent-primary);
}

.filter-values {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-1);
	padding: var(--space-1) 0 var(--space-2) 0;
}

.filter-pill {
	display: inline-flex;
	align-items: center;
	gap: var(--space-1);
	padding: var(--space-1) var(--space-3);
	background: color-mix(in srgb, var(--accent-text-muted) 8%, transparent);
	border: 1.5px solid transparent;
	border-radius: 999px;
	font-family: var(--font-sans);
	font-size: var(--text-2xs);
	font-weight: var(--weight-medium);
	color: var(--accent-text-muted);
	cursor: pointer;
	transition: all 0.12s;
}

.filter-pill:hover {
	border-color: var(--accent-primary);
	color: var(--accent-text);
}

.filter-pill.include {
	background: color-mix(in srgb, var(--color-leaf-500) 12%, transparent);
	border-color: var(--color-leaf-500);
	color: var(--color-leaf-500);
	font-weight: var(--weight-bold);
}

.filter-pill.exclude {
	background: color-mix(in srgb, var(--color-rose-400) 10%, transparent);
	border-color: var(--color-rose-400);
	color: var(--color-rose-400);
	text-decoration: line-through;
}

.filter-pill-icon {
	width: 1.1rem;
	height: 1.1rem;
	object-fit: contain;
	flex-shrink: 0;
	border-radius: var(--radius-full);
}

.filter-pill-count {
	font-size: var(--text-2xs);
	opacity: 0.6;
}

.filter-empty {
	font-size: var(--text-sm);
	color: var(--accent-text-muted);
	padding: var(--space-3) 0;
}

/* Tri-state checkbox filters — rendered as a checkbox-style row so the
 * three states (indeterminate / include / exclude) read naturally as a
 * single control rather than a cycling pill. */
.tristate-list {
	flex-direction: column;
	align-items: stretch;
	gap: var(--space-1);
}

.tristate-row {
	display: inline-flex;
	align-items: center;
	gap: var(--space-2);
	padding: var(--space-1) 0;
	background: none;
	border: none;
	cursor: pointer;
	font-family: var(--font-sans);
	font-size: var(--text-xs);
	color: var(--accent-text);
	text-align: left;
}

.tristate-row:hover .tristate-box {
	border-color: var(--accent-primary);
}

.tristate-box {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 1.1rem;
	height: 1.1rem;
	border: 1.5px solid color-mix(in srgb, var(--accent-text-muted) 30%, transparent);
	border-radius: var(--radius-sm);
	background: var(--accent-bg);
	color: var(--accent-text-muted);
	flex-shrink: 0;
	transition: all 0.12s;
}

.tristate-box.include {
	background: var(--color-leaf-500);
	border-color: var(--color-leaf-500);
	color: white;
}

.tristate-box.exclude {
	background: var(--color-rose-400);
	border-color: var(--color-rose-400);
	color: white;
}

.tristate-label {
	font-weight: var(--weight-medium);
}
</style>
