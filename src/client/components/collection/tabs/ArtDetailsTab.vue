<script setup lang="ts">
import { enumLabel } from "@shared/enums";
import type { GameItem } from "@shared/types";
import { computed } from "vue";
import ColorPill from "../ColorPill.vue";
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

interface ArtInfo {
	description: string | null;
	image_url: string | null;
	texture_url: string | null;
}

const realInfo = computed(() => (data.value.real_info as ArtInfo | undefined) ?? null);
const description = computed(() => realInfo.value?.description || null);

const buyEntries = computed(
	() => (data.value.buy as { price: number; currency: number; note?: string }[] | undefined) ?? [],
);
const availEntries = computed(
	() => (data.value.availability as { from: string; note: string | null }[] | undefined) ?? [],
);
const colors = computed(() => (data.value.colors as string[] | undefined) ?? []);
// `themes` and `hha_concepts` hold the same concept strings for art items —
// prefer themes but fall back when it's unpopulated.
const themes = computed(() => {
	const t = (data.value.themes as string[] | undefined) ?? [];
	if (t.length) return t;
	return (data.value.hha_concepts as string[] | undefined) ?? [];
});

const sizeLabel = computed(() => {
	const s = data.value.size as { width: number; length: number } | string | null | undefined;
	if (!s) return null;
	if (typeof s === "string") return s;
	return `${s.width}×${s.length}`;
});
</script>

<template>
	<DetailPanel>
		<DetailSection title="Details">
			<DetailGrid>
				<DetailField v-if="data.real_title" label="Title" :value="data.real_title as string" />
				<DetailField v-if="data.artist" label="Artist" :value="data.artist as string" />
				<DetailField v-if="data.year" label="Year" :value="data.year as string" />
				<DetailField v-if="data.art_style" label="Medium" :value="data.art_style as string" />
				<DetailField
					v-if="data.art_type != null"
					label="Type"
					:value="enumLabel('ArtType', data.art_type as number)"
				/>
				<DetailField
					v-if="data.subcategory != null"
					label="Category"
					:value="enumLabel('ArtCategory', data.subcategory as number) ?? (data.subcategory as string)"
				/>
				<DetailField v-if="sizeLabel" label="Size" :value="sizeLabel" />
				<DetailField v-if="data.has_fake" label="Has Fake" value="Yes" />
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
					v-if="data.hha_series"
					label="HHA Series"
					:value="data.hha_series as string"
				/>
				<DetailField v-if="data.tag" label="Tag" :value="data.tag as string" />
				<DetailField
					v-if="data.catalog != null"
					label="Catalog"
					:value="enumLabel('Catalog', data.catalog as number)"
				/>
				<DetailField
					v-if="data.lighting_type != null"
					label="Lighting"
					:value="enumLabel('LightingType', data.lighting_type as number)"
				/>
				<DetailField v-if="data.interactable === true" label="Interactable" value="Yes" />
				<DetailField
					v-if="data.version_added"
					label="Added In"
					:value="`v${data.version_added}`"
				/>
			</DetailGrid>

			<ChipField v-if="themes.length" label="Concepts">
				<ThemePill v-for="t in themes" :key="t" :label="t" />
			</ChipField>
			<ChipField v-if="colors.length" label="Colors">
				<ColorPill v-for="c in colors" :key="c" :color="c" />
			</ChipField>
		</DetailSection>

		<DetailSection v-if="description" title="Description">
			<p class="description-text">{{ description }}</p>
		</DetailSection>
	</DetailPanel>
</template>

<style scoped>
.description-text {
	margin: 0;
	font-size: var(--text-sm);
	line-height: 1.55;
	color: var(--accent-text);
}

.note {
	color: var(--accent-text-muted);
	font-size: var(--text-xs);
}
</style>
