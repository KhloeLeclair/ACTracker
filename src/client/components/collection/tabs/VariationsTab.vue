<script setup lang="ts">
import { itemImageUrl } from "@shared/item-image";
import type { GameItem } from "@shared/types";
import { Check } from "lucide-vue-next";
import { computed } from "vue";
import { useCollectionStore } from "@/stores/collection";
import { useItemDetailStore } from "@/stores/itemDetail";
import { useItemStore } from "@/stores/items";
import { useVillageStore } from "@/stores/village";
import ColorPill from "../ColorPill.vue";

const props = defineProps<{ item: GameItem }>();

const itemStore = useItemStore();
const itemDetail = useItemDetailStore();
const collectionStore = useCollectionStore();
const villageStore = useVillageStore();

interface DirectVariation {
	variation: string | null;
	pattern: string | null;
	image_url: string | null;
	colors?: string[];
	variant_id?: number | null;
	unique_entry_id?: string | null;
}

const data = computed(() => (props.item.data ?? {}) as Record<string, unknown>);

// Dedup'd (customizable) families ship a typed `variations[]` array on the
// single item. Show them in a static grid — each entry is just a visual
// reference, not a separate collectible.
const directVariations = computed<DirectVariation[]>(() => {
	const raw = data.value.variations;
	return Array.isArray(raw) ? (raw as DirectVariation[]) : [];
});

// Spread families (non-customizable furniture, clothing) ship one item per
// variant. Siblings share the same internalId (and usually the same name)
// within the category. Navigable between entries.
const siblings = computed<GameItem[]>(() => {
	const all = itemStore.itemsByCategory.get(props.item.category);
	if (!all) return [];
	const name = props.item.name;
	return all.filter((s) => s.name === name);
});

const mode = computed<"direct" | "spread" | "none">(() => {
	if (directVariations.value.length > 1) return "direct";
	if (siblings.value.length > 1) return "spread";
	return "none";
});

const primaryVillageId = computed(() => villageStore.villages[0]?.id ?? null);

function isCollected(item: GameItem): boolean {
	if (!primaryVillageId.value) return false;
	return (
		collectionStore
			.collectedByCategory(primaryVillageId.value)
			.get(item.category)
			?.has(item.id) ?? false
	);
}

function isCurrent(item: GameItem): boolean {
	return item.id === props.item.id;
}

function siblingLabel(s: GameItem): string {
	const d = (s.data ?? {}) as Record<string, unknown>;
	const variation = (d.variation_name as string | null) ?? null;
	const pattern = (d.pattern_name as string | null) ?? null;
	if (variation && pattern) return `${variation} · ${pattern}`;
	return variation ?? pattern ?? "Default";
}

function directLabel(v: DirectVariation): string {
	if (v.variation && v.pattern) return `${v.variation} · ${v.pattern}`;
	return v.variation ?? v.pattern ?? "Default";
}

function navigate(s: GameItem) {
	if (isCurrent(s)) return;
	itemDetail.openById(s.id);
}

function directImage(v: DirectVariation): string | null {
	return v.image_url ?? itemImageUrl(props.item);
}
</script>

<template>
	<div class="variations-tab">
		<div v-if="mode === 'none'" class="no-variations">
			This item has no other variations.
		</div>

		<!-- Dedup'd: visual reference only, no navigation. -->
		<div v-else-if="mode === 'direct'" class="variation-grid direct">
			<div
				v-for="(v, i) in directVariations"
				:key="v.variant_id ?? v.unique_entry_id ?? `${v.variation ?? ''}-${v.pattern ?? ''}-${i}`"
				class="variation-card static"
			>
				<div class="variation-image-wrap">
					<img
						v-if="directImage(v)"
						:src="directImage(v)!"
						:alt="directLabel(v)"
						class="variation-image"
						loading="lazy"
					/>
				</div>
				<span class="variation-label">{{ directLabel(v) }}</span>
				<div v-if="v.colors?.length" class="variation-colors">
					<ColorPill v-for="c in v.colors" :key="c" :color="c" />
				</div>
			</div>
		</div>

		<!-- Spread: each variant is a real sibling item. Navigable. -->
		<div v-else class="variation-grid spread">
			<button
				v-for="s in siblings"
				:key="s.id"
				type="button"
				class="variation-card"
				:class="{ current: isCurrent(s), collected: isCollected(s) }"
				@click="navigate(s)"
			>
				<Check v-if="isCollected(s)" :size="12" class="variation-check" />
				<div class="variation-image-wrap">
					<img
						v-if="itemImageUrl(s)"
						:src="itemImageUrl(s)!"
						:alt="siblingLabel(s)"
						class="variation-image"
						loading="lazy"
					/>
				</div>
				<span class="variation-label">{{ siblingLabel(s) }}</span>
			</button>
		</div>
	</div>
</template>

<style scoped>
.no-variations {
	font-size: var(--text-sm);
	color: var(--accent-text-muted);
}

.variation-grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(6rem, 1fr));
	gap: var(--space-3);
}

.variation-grid.direct {
	grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr));
}

.variation-card {
	position: relative;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: var(--space-2);
	padding: var(--space-3);
	background: none;
	border: 2px solid color-mix(in srgb, var(--accent-primary) 12%, transparent);
	border-radius: var(--radius-blob-xs);
	font-family: var(--font-sans);
}

/* Navigable (spread) cards are buttons; static (direct) cards are divs. */
button.variation-card {
	cursor: pointer;
	transition: border-color 0.15s, background 0.15s;
}

button.variation-card:hover {
	border-color: var(--accent-primary);
	background: color-mix(in srgb, var(--accent-primary) 4%, transparent);
}

.variation-card.current {
	border-color: var(--accent-primary);
	background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
}

.variation-card.collected {
	border-color: color-mix(in srgb, var(--accent-primary) 30%, transparent);
}

.variation-image-wrap {
	position: relative;
	width: 3rem;
	height: 3rem;
}

.variation-image {
	width: 100%;
	height: 100%;
	object-fit: contain;
}

.variation-check {
	position: absolute;
	top: var(--space-1);
	left: var(--space-1);
	color: white;
	background: var(--accent-primary);
	border-radius: var(--radius-full);
	padding: 1px;
}

.variation-label {
	font-size: var(--text-2xs);
	font-weight: var(--weight-medium);
	color: var(--accent-text-muted);
	text-align: center;
	line-height: 1.3;
	overflow: hidden;
	text-overflow: ellipsis;
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
}

.variation-card.current .variation-label {
	color: var(--accent-primary);
	font-weight: var(--weight-bold);
}

.variation-colors {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-1);
	justify-content: center;
}
</style>
