<script setup lang="ts">
import type { GameItem } from "@shared/types";
import { computed } from "vue";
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

const seasonEvents = computed(() => (data.value.season_event as string[] | undefined) ?? []);
const source = computed(() => {
	const raw = data.value.source as string[] | string | null;
	const notes = data.value.source_notes as string | null;
	const joined = Array.isArray(raw) ? raw.join("; ") : raw;
	if (!joined) return null;
	return notes ? `${joined} — ${notes}` : joined;
});
</script>

<template>
	<DetailPanel>
		<DetailSection title="Details">
			<DetailGrid>
				<DetailField v-if="data.number != null" label="Number" :value="`#${data.number}`" />
				<DetailField v-if="source" label="Source" :value="source" />
				<DetailField v-if="data.version_added" label="Added In" :value="`v${data.version_added}`" />
				<DetailField v-if="data.unlocked === false" label="Status">
					<span class="note">Locked / unreleased</span>
				</DetailField>
			</DetailGrid>

			<ChipField v-if="seasonEvents.length" label="Season / Event">
				<ThemePill v-for="e in seasonEvents" :key="e" :label="e" />
			</ChipField>
		</DetailSection>
	</DetailPanel>
</template>

<style scoped>
.note {
	color: var(--accent-text-muted);
	font-size: var(--text-xs);
	font-style: italic;
}
</style>
