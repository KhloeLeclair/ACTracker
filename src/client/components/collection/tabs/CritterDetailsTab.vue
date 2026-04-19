<script setup lang="ts">
import { enumLabel } from "@shared/enums";
import { itemImageUrl } from "@shared/item-image";
import type { GameItem, Hemisphere } from "@shared/types";
import { useLocalStorage } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { useItemDetailStore } from "@/stores/itemDetail";
import { useVillageStore } from "@/stores/village";
import { formatTimeRange, type TimeRange } from "@/lib/time-utils";
import ColorPill from "../ColorPill.vue";
import TimelineBar from "../TimelineBar.vue";
import {
	ChipField,
	DetailField,
	DetailGrid,
	DetailPanel,
	DetailSection,
} from "../detail";

const props = defineProps<{ item: GameItem }>();
const data = computed(() => (props.item.data ?? {}) as Record<string, unknown>);

const villageStore = useVillageStore();
const itemDetailStore = useItemDetailStore();
const persistedHemisphere = useLocalStorage<Hemisphere>("actracker-hemisphere", "north");

const monthNames = [
	"Jan", "Feb", "Mar", "Apr", "May", "Jun",
	"Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const currentMonth = new Date().getMonth() + 1;

/** Default hemisphere for the grid. Falls back through three levels:
 *  the village the modal was opened from (when available), the global
 *  `actracker-hemisphere` setting shared with the dashboard, or `north`. */
const defaultHemisphere = computed<Hemisphere>(() => {
	const ctx = itemDetailStore.contextVillageId;
	if (ctx) {
		const village = villageStore.villages.find((v) => v.id === ctx);
		if (village) return village.hemisphere as Hemisphere;
	}
	return persistedHemisphere.value;
});

/** Live hemisphere displayed in the grid. Initialized to the default and
 *  reset whenever the modal switches critters so a toggled override
 *  doesn't leak between items. */
const activeHemisphere = ref<Hemisphere>(defaultHemisphere.value);
watch(
	() => props.item.id,
	() => {
		activeHemisphere.value = defaultHemisphere.value;
	},
);

const northMonths = computed(() => (data.value.north_months as number[] | undefined) ?? []);
const southMonths = computed(() => (data.value.south_months as number[] | undefined) ?? []);
const northTimes = computed(
	() => (data.value.north_times as Record<number, TimeRange | null> | undefined) ?? {},
);
const southTimes = computed(
	() => (data.value.south_times as Record<number, TimeRange | null> | undefined) ?? {},
);

const activeMonths = computed(() =>
	activeHemisphere.value === "north" ? northMonths.value : southMonths.value,
);
const activeTimes = computed(() =>
	activeHemisphere.value === "north" ? northTimes.value : southTimes.value,
);

const currentRange = computed(() => activeTimes.value[currentMonth] ?? null);
const currentTimeString = computed(() => formatTimeRange(currentRange.value));

function timeLabel(month: number): string | null {
	return formatTimeRange(activeTimes.value[month]);
}

const buy = computed(
	() => (data.value.buy as { price: number; currency: number }[] | undefined) ?? [],
);
const availability = computed(
	() => (data.value.availability as { from: string; note: string | null }[] | undefined) ?? [],
);
const catchphrases = computed(() => (data.value.catchphrases as string[] | undefined) ?? []);
const description = computed(() => (data.value.description as string | null) ?? null);
const colors = computed(() => (data.value.colors as string[] | undefined) ?? []);

/** The critter's furniture/tank form image, pulled from the xlsx
 *  `furniture_filename` field. Resolves to the acnhcdn `FtrIcon/` subdir
 *  via itemImageUrl's category shim, so no bespoke URL builder needed. */
const furnitureImage = computed(() => {
	const filename = data.value.furniture_filename as string | null | undefined;
	if (!filename) return null;
	return itemImageUrl({ image: filename, category: "furniture", data: null });
});
</script>

<template>
	<DetailPanel>
		<!-- Catchphrases — flavor text spoken after a successful catch -->
		<section v-if="catchphrases.length" class="catchphrases">
			<blockquote v-for="(phrase, i) in catchphrases" :key="i">{{ phrase }}</blockquote>
		</section>

		<!-- Availability: timeline of the currently-active window + a month
		grid restricted to the active hemisphere. -->
		<section class="availability">
			<div class="availability-header">
				<h3>Availability</h3>
				<div class="hemisphere-toggle" role="group" aria-label="Hemisphere">
					<button
						type="button"
						class="hemi-btn"
						:class="{ active: activeHemisphere === 'north' }"
						:aria-pressed="activeHemisphere === 'north'"
						@click="activeHemisphere = 'north'"
					>
						North
					</button>
					<button
						type="button"
						class="hemi-btn"
						:class="{ active: activeHemisphere === 'south' }"
						:aria-pressed="activeHemisphere === 'south'"
						@click="activeHemisphere = 'south'"
					>
						South
					</button>
				</div>
			</div>

			<!-- Current time window — stacked on its own line so the timeline
			below gets the full container width and its labels breathe. -->
			<div v-if="currentRange" class="current-window">
				<span class="current-window-label">{{ currentTimeString }}</span>
				<TimelineBar :range="currentRange" :show-now-marker="true" />
			</div>
			<p v-else class="current-window-empty">
				Not available in {{ activeHemisphere === 'north' ? 'the Northern' : 'the Southern' }} hemisphere this month.
			</p>

			<!-- Month grid: 6 across, 2 rows. Active months show their time
			range below the label; off-months dim out. -->
			<div class="month-grid">
				<div
					v-for="(name, idx) in monthNames"
					:key="idx"
					class="month-cell"
					:class="{
						available: activeMonths.includes(idx + 1),
						current: idx + 1 === currentMonth,
					}"
					:title="timeLabel(idx + 1) ?? 'Not available'"
				>
					<span class="month-label">{{ name }}</span>
					<span v-if="activeMonths.includes(idx + 1)" class="month-time">
						{{ timeLabel(idx + 1) ?? '' }}
					</span>
				</div>
			</div>
		</section>

		<!-- Critter facts -->
		<DetailSection title="Details">
			<DetailGrid>
				<DetailField v-if="data.number != null" label="Critterpedia #" :value="data.number as number" />
				<DetailField v-if="data.location" label="Location" :value="data.location as string" />
				<DetailField
					v-if="data.shadow != null"
					label="Shadow"
					:value="enumLabel('Shadow', data.shadow as number)"
				/>
				<DetailField
					v-if="data.shadow_movement != null"
					label="Movement"
					:value="enumLabel('MovementSpeed', data.shadow_movement as number)"
				/>
				<DetailField
					v-if="data.weather != null"
					label="Weather"
					:value="enumLabel('Weather', data.weather as number)"
				/>
				<DetailField
					v-if="data.rarity != null"
					label="Rarity"
					:value="enumLabel('Rarity', data.rarity as number)"
				/>
				<DetailField
					v-if="data.spawn_rates"
					label="Spawn Rate"
					:value="data.spawn_rates as string"
				/>
				<DetailField
					v-if="data.total_catch != null && (data.total_catch as number) > 0"
					label="Unlock After"
					:value="`${data.total_catch} catches`"
				/>
				<DetailField
					v-if="data.sell_nook != null"
					label="Sell (Nook)"
					:value="`${(data.sell_nook as number).toLocaleString()} Bells`"
				/>
				<DetailField
					v-if="data.sell_cj != null"
					label="Sell (C.J.)"
					:value="`${(data.sell_cj as number).toLocaleString()} Bells`"
				/>
				<DetailField
					v-if="data.sell_flick != null"
					label="Sell (Flick)"
					:value="`${(data.sell_flick as number).toLocaleString()} Bells`"
				/>
				<template v-for="(entry, i) in buy" :key="'buy' + i">
					<DetailField label="Buy">
						{{ entry.price.toLocaleString() }} {{ enumLabel("Currency", entry.currency) ?? "Bells" }}
					</DetailField>
				</template>
				<DetailField
					v-if="data.tank_width != null && data.tank_length != null"
					label="Tank Size"
					:value="`${data.tank_width} × ${data.tank_length}`"
				/>
				<DetailField
					v-if="data.catch_difficulty != null"
					label="Difficulty"
					:value="enumLabel('CatchDifficulty', data.catch_difficulty as number)"
				/>
				<DetailField
					v-if="data.vision != null"
					label="Vision"
					:value="enumLabel('Vision', data.vision as number)"
				/>
				<template v-for="(entry, i) in availability" :key="'avail' + i">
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
					v-if="data.lighting_type != null"
					label="Lighting"
					:value="enumLabel('LightingType', data.lighting_type as number)"
				/>
			</DetailGrid>

			<ChipField v-if="colors.length" label="Colors">
				<ColorPill v-for="c in colors" :key="c" :color="c" />
			</ChipField>
		</DetailSection>

		<!-- Museum plaque: the critter's furniture/tank form image paired
		with Blathers' description. Both are flavor content, so putting
		them together reads as a single display card rather than two
		unrelated blocks. The image floats to the left and text wraps;
		if the text outruns the image the column flows below naturally. -->
		<section v-if="description || furnitureImage" class="description">
			<h3>Description</h3>
			<div class="description-body">
				<img
					v-if="furnitureImage"
					:src="furnitureImage"
					:alt="`${item.name} furniture form`"
					class="furniture-image"
					loading="lazy"
				/>
				<p v-if="description">{{ description }}</p>
			</div>
		</section>
	</DetailPanel>
</template>

<style scoped>
section h3 {
	margin: 0;
	font-size: var(--text-base);
	font-weight: var(--weight-bold);
	color: var(--accent-text);
}

/* ── Availability section ─────────────────────────────────────────── */

.availability {
	display: flex;
	flex-direction: column;
	gap: var(--space-3);
}

.availability-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-3);
}

/* Hemisphere toggle — segmented control with two pill buttons. The
* active one gets the accent color; the other stays muted so the user's
* current context is unambiguous. */
.hemisphere-toggle {
	display: inline-flex;
	padding: 2px;
	background: color-mix(in srgb, var(--accent-primary) 6%, transparent);
	border: 1px solid color-mix(in srgb, var(--accent-primary) 14%, transparent);
	border-radius: 999px;
}

.hemi-btn {
	padding: var(--space-1) var(--space-4);
	background: none;
	border: none;
	font-family: var(--font-sans);
	font-size: var(--text-xs);
	font-weight: var(--weight-medium);
	color: var(--accent-text-muted);
	border-radius: 999px;
	cursor: pointer;
	transition: background 0.15s, color 0.15s;
}

.hemi-btn:hover:not(.active) {
	color: var(--accent-text);
}

.hemi-btn.active {
	background: var(--accent-primary);
	color: white;
}

/* Current-month time window — label on its own line so the timeline
* below gets the full width. */
.current-window {
	display: flex;
	flex-direction: column;
	gap: var(--space-2);
}

.current-window-label {
	font-size: var(--text-sm);
	font-weight: var(--weight-semibold);
	color: var(--accent-text);
}

.current-window-empty {
	margin: 0;
	font-size: var(--text-sm);
	font-style: italic;
	color: var(--accent-text-muted);
}

/* Month grid: 6 wide × 2 tall — matches the layout users are used to
* from the old modal and catalogue.ac. Each cell is large enough for the
* month name + a one-line time range underneath. */
.month-grid {
	display: grid;
	grid-template-columns: repeat(6, 1fr);
	gap: var(--space-1);
}

.month-cell {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 2px;
	padding: var(--space-1);
	background: color-mix(in srgb, var(--accent-text-muted) 6%, transparent);
	border: 1px solid transparent;
	border-radius: var(--radius-blob-xs);
	font-size: var(--text-xs);
	color: var(--accent-text-muted);
	opacity: 0.55;
	transition: opacity 0.12s, border-color 0.12s;
}

.month-cell.available {
	background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
	color: var(--accent-text);
	opacity: 1;
}

.month-cell.current {
	border-color: var(--accent-primary);
	box-shadow: 0 0 0 1px var(--accent-primary);
}

.month-label {
	font-weight: var(--weight-bold);
	font-size: var(--text-sm);
	color: var(--accent-text);
}

.month-time {
	font-size: calc(var(--text-xs) * 0.9);
	color: var(--accent-text-muted);
	white-space: nowrap;
	line-height: 1.2;
}

/* Museum plaque: furniture/tank image on the left, Blathers' narration
 * on the right. Using `float` so the paragraph naturally wraps around
 * the image when the text is long, then flows underneath it — matches
 * how a real museum label card reads. */
.description {
	display: flex;
	flex-direction: column;
	gap: var(--space-3);
}

.description-body {
	display: block;
}

.description-body::after {
	content: "";
	display: block;
	clear: both;
}

.furniture-image {
	float: left;
	width: 9rem;
	height: 9rem;
	object-fit: contain;
	margin: 0 var(--space-5) var(--space-3) 0;
	padding: var(--space-3);
	background: color-mix(in srgb, var(--accent-primary) 5%, transparent);
	border: 1px solid color-mix(in srgb, var(--accent-primary) 12%, transparent);
	border-radius: var(--radius-blob-xs);
	image-rendering: pixelated;
}

.description p {
	margin: 0;
	font-size: var(--text-sm);
	line-height: 1.55;
	color: var(--accent-text);
}

@media (max-width: 480px) {
	.furniture-image {
		float: none;
		display: block;
		margin: 0 auto var(--space-4);
	}
}

.catchphrases {
	display: flex;
	flex-direction: column;
	gap: var(--space-3);
}

.catchphrases blockquote {
	margin: 0;
	padding: var(--space-3) var(--space-4);
	background: color-mix(in srgb, var(--accent-primary) 6%, transparent);
	border-left: 3px solid var(--accent-primary);
	border-radius: var(--radius-blob-xs);
	font-style: italic;
	font-size: var(--text-sm);
	color: var(--accent-text);
}

/* Keep the grid readable on narrow modal widths: collapse to a 3-wide
* grid that naturally gives 4 rows. */
@media (max-width: 560px) {
	.month-grid {
		grid-template-columns: repeat(3, 1fr);
	}
}
</style>
