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

const buyEntries = computed(
	() => (data.value.buy as { price: number; currency: number; note?: string }[] | undefined) ?? [],
);
const availEntries = computed(
	() => (data.value.availability as { from: string; note: string | null }[] | undefined) ?? [],
);
const colors = computed(() => (data.value.colors as string[] | undefined) ?? []);
const styles = computed(() => (data.value.styles as number[] | undefined) ?? []);
const labelThemes = computed(() => (data.value.label_themes as string[] | undefined) ?? []);
const seasonEvents = computed(() => (data.value.season_event as string[] | undefined) ?? []);
</script>

<template>
	<DetailPanel>
		<DetailSection title="Details">
			<DetailGrid>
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
				<DetailField v-if="data.subcategory" label="Subcategory" :value="data.subcategory as string" />
				<DetailField v-if="data.type" label="Type" :value="data.type as string" />
				<DetailField
					v-if="data.gender != null"
					label="Gender"
					:value="enumLabel('ClothingGender', data.gender as number)"
				/>
				<DetailField
					v-if="data.villager_gender != null && data.villager_gender !== data.gender"
					label="Villager Gender"
					:value="enumLabel('ClothingGender', data.villager_gender as number)"
				/>
				<DetailField v-if="data.vill_equip" label="Villagers" value="Can wear" />
				<DetailField
					v-if="data.seasonality != null"
					label="Seasonality"
					:value="enumLabel('Season', data.seasonality as number)"
				/>
				<DetailField
					v-if="data.mannequin_season != null"
					label="Mannequin Season"
					:value="enumLabel('Season', data.mannequin_season as number)"
				/>
				<DetailField
					v-if="data.primary_shape"
					label="Primary Shape"
					:value="data.primary_shape as string"
				/>
				<DetailField
					v-if="data.secondary_shape"
					label="Secondary Shape"
					:value="data.secondary_shape as string"
				/>
				<DetailField
					v-if="data.hha_base != null"
					label="HHA Points"
					:value="data.hha_base as number"
				/>
				<DetailField
					v-if="data.catalog != null"
					label="Catalog"
					:value="enumLabel('Catalog', data.catalog as number)"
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

			<ChipField v-if="labelThemes.length" label="Themes">
				<ThemePill v-for="t in labelThemes" :key="t" :label="t" />
			</ChipField>
			<ChipField v-if="styles.length" label="Styles">
				<ThemePill v-for="s in styles" :key="s" :label="enumLabel('Style', s) ?? s" />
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
</style>
