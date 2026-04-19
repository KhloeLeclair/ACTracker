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
} from "../detail";

const props = defineProps<{ item: GameItem }>();
const data = computed(() => (props.item.data ?? {}) as Record<string, unknown>);

const description = computed(() => (data.value.description as string | null) ?? null);
const colors = computed(() => (data.value.colors as string[] | undefined) ?? []);
const buyEntries = computed(
	() => (data.value.buy as { price: number; currency: number; note?: string }[] | undefined) ?? [],
);
const availEntries = computed(
	() => (data.value.availability as { from: string; note: string | null }[] | undefined) ?? [],
);

/** Museum room is stored as a number from Nookipedia's group endpoint,
 *  or as a "Room N" string from the xlsx fallback for singletons. */
const museumRoom = computed(() => {
	const v = data.value.museum_room;
	if (v == null) return null;
	if (typeof v === "number") return `Room ${v}`;
	return String(v);
});

const fossilGroup = computed(() => (data.value.fossil_group as string | null) ?? null);

function formatSize(): string | null {
	const s = data.value.size as { width: number; length: number } | string | null | undefined;
	if (!s) return null;
	if (typeof s === "string") return s;
	return `${s.width}×${s.length}`;
}
</script>

<template>
	<DetailPanel>
		<DetailSection title="Details">
			<DetailGrid>
				<DetailField v-if="museumRoom" label="Museum" :value="museumRoom" />
				<DetailField v-if="fossilGroup" label="Fossil Group" :value="fossilGroup" />
				<DetailField
					v-if="data.sell_price != null"
					label="Sell Price"
					:value="`${(data.sell_price as number).toLocaleString()} Bells`"
				/>
				<template v-for="(entry, i) in buyEntries" :key="'buy' + i">
					<DetailField label="Buy">
						{{ entry.price.toLocaleString() }} {{ enumLabel("Currency", entry.currency) ?? "Bells" }}
					</DetailField>
				</template>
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
				<DetailField v-if="formatSize()" label="Size" :value="formatSize()!" />
				<DetailField
					v-if="data.catalog != null"
					label="Catalog"
					:value="enumLabel('Catalog', data.catalog as number)"
				/>
				<DetailField
					v-if="data.interactable != null"
					label="Interactable"
					:value="data.interactable ? 'Yes' : 'No'"
				/>
				<DetailField
					v-if="data.version_added"
					label="Added In"
					:value="`v${data.version_added}`"
				/>
			</DetailGrid>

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
</style>
