<script setup lang="ts">
import { enumLabel } from "@shared/enums";
import type { GameItem } from "@shared/types";
import { computed } from "vue";
import ColorPill from "../ColorPill.vue";
import ItemLink from "../ItemLink.vue";
import {
	ChipField,
	DetailField,
	DetailGrid,
	DetailPanel,
	DetailSection,
	ThemePill,
} from "../detail";

const props = defineProps<{ item: GameItem }>();
const data = computed(() => (props.item.data ?? {}) as Record<string, unknown>);

interface BuyEntry {
	currency: number;
	price: number;
	note?: string;
}
interface Material {
	id: string | null;
	name: string;
	image: string | null;
	count: number;
}
interface CraftedItem {
	id: string | null;
	name: string;
	image: string | null;
}
interface Availability {
	from: string;
	note: string | null;
}
interface Size {
	width: number;
	length: number;
}

const buy = computed(() => (data.value.buy as BuyEntry[] | undefined) ?? []);
const materials = computed(() => (data.value.materials as Material[] | undefined) ?? []);
const craftedItem = computed(() => (data.value.crafted_item as CraftedItem | null | undefined) ?? null);
const availability = computed(
	() => (data.value.availability as Availability[] | undefined) ?? [],
);
const colors = computed(() => (data.value.colors as string[] | undefined) ?? []);
// `themes` falls back to `hha_concepts` at import time, so prefer whichever is populated —
// the two fields hold the same concept strings for furniture/interior items.
const themes = computed(() => {
	const t = (data.value.themes as string[] | undefined) ?? [];
	if (t.length) return t;
	return (data.value.hha_concepts as string[] | undefined) ?? [];
});
const seasonEvents = computed(() => (data.value.season_event as string[] | undefined) ?? []);
const size = computed(() => data.value.size as Size | string | null | undefined);

function formatBuy(b: BuyEntry): string {
	const currency = enumLabel("Currency", b.currency) ?? "Bells";
	return `${b.price.toLocaleString()} ${currency}`;
}

function formatSize(s: Size | string | null | undefined): string | null {
	if (!s) return null;
	if (typeof s === "string") return s;
	return `${s.width}×${s.length}`;
}

function formatGrid(): string | null {
	const w = data.value.grid_width as number | null | undefined;
	const l = data.value.grid_length as number | null | undefined;
	if (w == null || l == null) return null;
	return `${w}×${l}`;
}
</script>

<template>
	<DetailPanel>
		<DetailSection title="Details">
			<DetailGrid>
				<DetailField v-if="craftedItem" label="Crafts">
					<ItemLink :id="craftedItem.id" :name="craftedItem.name" :image="craftedItem.image" />
				</DetailField>
				<template v-for="(entry, i) in buy" :key="'buy' + i">
					<DetailField label="Buy">
						{{ formatBuy(entry) }}
						<span v-if="entry.note" class="note">— {{ entry.note }}</span>
					</DetailField>
				</template>
				<DetailField
					v-if="data.sell_price != null"
					label="Sell"
					:value="`${(data.sell_price as number).toLocaleString()} Bells`"
				/>
				<template v-for="(entry, i) in availability" :key="'src' + i">
					<DetailField label="Source">
						{{ entry.from }}<template v-if="entry.note"> — {{ entry.note }}</template>
					</DetailField>
				</template>
				<DetailField
					v-if="data.hha_base != null"
					label="HHA Points"
					:value="data.hha_base as number"
				/>
				<DetailField
					v-if="data.hha_category != null"
					label="HHA Category"
					:value="enumLabel('HhaCategory', data.hha_category as number)"
				/>
				<DetailField
					v-if="data.hha_series"
					label="HHA Series"
					:value="data.hha_series as string"
				/>
				<DetailField
					v-if="data.item_series"
					label="Series"
					:value="data.item_series as string"
				/>
				<DetailField v-if="data.item_set" label="Set" :value="data.item_set as string" />
				<DetailField v-if="data.tag" label="Tag" :value="data.tag as string" />
				<DetailField v-if="data.subcategory" label="Subcategory" :value="data.subcategory as string" />
				<DetailField v-if="data.fossil_group" label="Fossil Group" :value="data.fossil_group as string" />
				<DetailField
					v-if="data.sound_type != null"
					label="Sound"
					:value="enumLabel('SoundType', data.sound_type as number)"
				/>
				<DetailField
					v-if="data.speaker_type != null"
					label="Speaker"
					:value="enumLabel('SpeakerType', data.speaker_type as number)"
				/>
				<DetailField
					v-if="data.lighting_type != null"
					label="Lighting"
					:value="enumLabel('LightingType', data.lighting_type as number)"
				/>
				<DetailField
					v-if="data.catalog != null"
					label="Catalog"
					:value="enumLabel('Catalog', data.catalog as number)"
				/>
				<DetailField v-if="formatSize(size)" label="Size" :value="formatSize(size)!" />
				<DetailField v-if="formatGrid()" label="Grid" :value="formatGrid()!" />
				<DetailField
					v-if="data.height != null"
					label="Height"
					:value="data.height as number"
				/>
				<DetailField
					v-if="data.stack_size != null"
					label="Stack Size"
					:value="data.stack_size as number"
				/>
				<DetailField
					v-if="data.food_power != null"
					label="Food Power"
					:value="data.food_power as number"
				/>
				<DetailField
					v-if="data.interactable === true"
					label="Interactable"
					value="Yes"
				/>
				<DetailField v-if="data.outdoor === true" label="Placement" value="Outdoor" />
				<DetailField v-if="data.door_decor === true" label="Door Décor" value="Yes" />
				<DetailField
					v-if="data.customizable === true"
					label="Customizable"
					:value="data.custom_kits != null ? `${data.custom_kits} kit${(data.custom_kits as number) === 1 ? '' : 's'}` : 'Yes'"
				/>
				<DetailField v-if="data.lucky === true" label="Lucky Item" value="Yes" />
				<DetailField
					v-if="data.cyrus_price != null"
					label="Cyrus Customize"
					:value="`${(data.cyrus_price as number).toLocaleString()} Bells`"
				/>
				<DetailField
					v-if="data.unlocked === false"
					label="Status"
				>
					<span class="note">Locked / unreleased</span>
				</DetailField>
				<DetailField
					v-if="data.version_added"
					label="Added In"
					:value="`v${data.version_added}`"
				/>
			</DetailGrid>

			<ChipField v-if="themes.length" label="Concepts">
				<ThemePill v-for="t in themes" :key="t" :label="t" />
			</ChipField>
			<ChipField v-if="materials.length" label="Materials">
				<span v-for="m in materials" :key="m.name" class="material-chip">
					<span class="material-count">{{ m.count }}×</span>
					<ItemLink :id="m.id" :name="m.name" :image="m.image" />
				</span>
			</ChipField>
			<ChipField v-if="seasonEvents.length" label="Season / Event">
				<ThemePill v-for="e in seasonEvents" :key="e" :label="e" />
			</ChipField>
			<ChipField v-if="colors.length" label="Colors">
				<ColorPill v-for="c in colors" :key="c" :color="c" />
			</ChipField>
		</DetailSection>

		<DetailSection v-if="data.notes" title="Notes">
			<p class="notes-text">{{ data.notes }}</p>
		</DetailSection>
	</DetailPanel>
</template>

<style scoped>
.note {
	color: var(--accent-text-muted);
	font-size: var(--text-xs);
}

.notes-text {
	margin: 0;
	font-size: var(--text-sm);
	line-height: 1.55;
	color: var(--accent-text);
}

.material-chip {
	display: inline-flex;
	align-items: center;
	gap: var(--space-1);
	padding: var(--space-1) var(--space-2);
	background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
	border-radius: var(--radius-sm);
	font-size: var(--text-sm);
}

.material-count {
	color: var(--accent-text-muted);
	font-weight: var(--weight-medium);
}
</style>
