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

const buyEntries = computed(
	() => (data.value.buy as { price: number; currency: number; note?: string }[] | undefined) ?? [],
);
const availEntries = computed(
	() => (data.value.availability as { from: string; note: string | null }[] | undefined) ?? [],
);
const materials = computed(
	() => (data.value.materials as { id: string | null; name: string; image: string | null; count: number }[] | undefined) ?? [],
);
const colors = computed(() => (data.value.colors as string[] | undefined) ?? []);
// `themes` falls back to `hha_concepts` at import time — show one row.
const themes = computed(() => {
	const t = (data.value.themes as string[] | undefined) ?? [];
	if (t.length) return t;
	return (data.value.hha_concepts as string[] | undefined) ?? [];
});
const seasonEvents = computed(() => (data.value.season_event as string[] | undefined) ?? []);
</script>

<template>
	<DetailPanel>
		<DetailSection title="Details">
			<DetailGrid>
				<DetailField v-if="data.uses" label="Durability" :value="`${data.uses} uses`" />
				<DetailField v-if="data.subcategory" label="Subcategory" :value="data.subcategory as string" />
				<template v-for="(entry, i) in buyEntries" :key="'buy' + i">
					<DetailField label="Buy">
						{{ entry.price.toLocaleString() }} {{ enumLabel("Currency", entry.currency) ?? "Bells" }}
						<span v-if="entry.note" class="note">— {{ entry.note }}</span>
					</DetailField>
				</template>
				<DetailField
					v-if="data.sell_price != null"
					label="Sell"
					:value="`${(data.sell_price as number).toLocaleString()} Bells`"
				/>
				<template v-for="(entry, i) in availEntries" :key="'src' + i">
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
				<DetailField v-if="data.item_set" label="Set" :value="data.item_set as string" />
				<DetailField v-if="data.item_series" label="Series" :value="data.item_series as string" />
				<DetailField v-if="data.tag" label="Tag" :value="data.tag as string" />
				<DetailField
					v-if="data.catalog != null"
					label="Catalog"
					:value="enumLabel('Catalog', data.catalog as number)"
				/>
				<DetailField
					v-if="data.customizable === true"
					label="Customizable"
					:value="data.custom_kits != null ? `${data.custom_kits} kit${(data.custom_kits as number) === 1 ? '' : 's'}` : 'Yes'"
				/>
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
.notes-text {
	margin: 0;
	font-size: var(--text-sm);
	line-height: 1.55;
	color: var(--accent-text);
}

.note {
	color: var(--accent-text-muted);
	font-size: var(--text-xs);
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
