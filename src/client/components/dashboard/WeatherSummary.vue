<script setup lang="ts">
import type { Village } from "@shared/types";
import { Weather } from "@shared/weather";
import { useLocalStorage } from "@vueuse/core";
import {
	ChevronDown,
	ChevronRight,
	Cloud,
	CloudDrizzle,
	CloudRain,
	CloudSun,
	RainbowIcon,
	Sparkles,
	Sun,
} from "lucide-vue-next";
import { computed, toRef } from "vue";
import { useVillageWeather } from "@/composables/useVillageWeather";
import { formatRange as formatHourRange, formatTime } from "@/lib/time-format";

/**
 * Compact per-village weather row for the dashboard. One per village;
 * villages without a weatherSeed are filtered out by the caller so this
 * component always has data to render.
 *
 * Shows: current conditions, today's rain/rainbow/meteor shower highlights,
 * a tiny 24-hour strip, and a live meteor countdown if one is active.
 * Collapses inline (per-village localStorage) to reduce clutter on the
 * dashboard when multiple villages are tracked.
 */
const props = defineProps<{
	village: Village;
}>();

const villageRef = toRef(() => props.village);
const { hasSeed, todayForecast, todayMeteors, currentHour, currentWeather, countdownText } =
	useVillageWeather(() => villageRef.value);

const collapsed = useLocalStorage<boolean>(
	`actracker-weather-collapsed-${props.village.id}`,
	false,
);

// ── Helpers ──

function weatherIcon(w: Weather | null) {
	switch (w) {
		case Weather.Clear:
			return Sun;
		case Weather.Sunny:
			return CloudSun;
		case Weather.Cloudy:
			return Cloud;
		case Weather.RainClouds:
			return Cloud;
		case Weather.Rain:
			return CloudRain;
		case Weather.HeavyRain:
			return CloudDrizzle;
		default:
			return Sun;
	}
}

function weatherLabel(w: Weather | null): string {
	switch (w) {
		case Weather.Clear:
			return "Clear";
		case Weather.Sunny:
			return "Sunny";
		case Weather.Cloudy:
			return "Cloudy";
		case Weather.RainClouds:
			return "Overcast";
		case Weather.Rain:
			return "Rain";
		case Weather.HeavyRain:
			return "Heavy rain";
		default:
			return "—";
	}
}

function weatherClass(w: Weather): string {
	if (w === Weather.Rain || w === Weather.HeavyRain) return "rain";
	if (w === Weather.RainClouds || w === Weather.Cloudy) return "cloud";
	return "fine";
}

function hourRanges(hours: number[]): { start: number; end: number }[] {
	if (hours.length === 0) return [];
	const sorted = [...hours].sort((a, b) => a - b);
	const ranges: { start: number; end: number }[] = [];
	let start = sorted[0];
	let prev = sorted[0];
	for (let i = 1; i < sorted.length; i++) {
		if (sorted[i] === prev + 1) {
			prev = sorted[i];
		} else {
			ranges.push({ start, end: prev });
			start = sorted[i];
			prev = sorted[i];
		}
	}
	ranges.push({ start, end: prev });
	return ranges;
}

function formatRange(r: { start: number; end: number }): string {
	if (r.start === r.end) return formatHourRange(r.start, r.start + 1);
	return formatHourRange(r.start, r.end + 1);
}

const rainRanges = computed(() => {
	const f = todayForecast.value;
	if (!f?.hasRain) return [];
	return hourRanges(f.rainHours);
});

const totalMeteors = computed(() => todayMeteors.value.reduce((sum, m) => sum + m.starCount, 0));
</script>

<template>
  <div v-if="hasSeed && todayForecast" class="weather-summary">
    <div class="ws-header" @click="collapsed = !collapsed">
      <component :is="collapsed ? ChevronRight : ChevronDown" :size="14" />
      <component :is="weatherIcon(currentWeather)" :size="18" class="ws-current-icon" />
      <span class="ws-village">{{ village.name }}</span>
      <span class="ws-current-label">{{ weatherLabel(currentWeather) }}</span>
      <span class="ws-current-hour">{{ formatTime(currentHour, 0) }}</span>
    </div>

    <div v-if="!collapsed" class="ws-body">
      <!-- Compact event chips -->
      <div class="ws-events">
        <div v-if="rainRanges.length > 0" class="ws-chip rain-chip">
          <CloudRain :size="12" />
          <span>Rain {{ rainRanges.map(formatRange).join(', ') }}</span>
        </div>
        <div v-else class="ws-chip dry-chip">
          <Sun :size="12" />
          <span>No rain</span>
        </div>

        <div v-if="todayForecast.rainbow" class="ws-chip rainbow-chip">
          <RainbowIcon :size="12" />
          <span>
            {{ todayForecast.rainbow.count === 2 ? 'Double' : 'Rainbow' }}
            at {{ formatTime(todayForecast.rainbow.hour, 0) }}
          </span>
        </div>

        <div v-if="todayForecast.canHaveMeteors" class="ws-chip meteor-chip">
          <Sparkles :size="12" />
          <span>
            {{ todayForecast.meteorShowerType === 'heavy' ? 'Heavy' : 'Light' }} shower ·
            ~{{ totalMeteors }}<template v-if="countdownText">
              · next in <span class="countdown-inline">{{ countdownText }}</span></template>
          </span>
        </div>
      </div>

      <!-- Tiny hourly timeline -->
      <div class="ws-timeline">
        <div
          v-for="(w, h) in todayForecast.hourlyWeather"
          :key="h"
          class="ws-cell"
          :class="[weatherClass(w), { now: h === currentHour }]"
          :title="`${formatTime(h, 0)}: ${weatherLabel(w)}`"
        >
          <component :is="weatherIcon(w)" :size="11" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.weather-summary {
  background: var(--accent-surface);
  border-radius: var(--radius-blob-subtle);
  overflow: hidden;
}

.ws-header {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-5);
  cursor: pointer;
  transition: background 0.15s;
}

.ws-header:hover {
  background: color-mix(in srgb, var(--accent-primary) 4%, transparent);
}

.ws-current-icon {
  color: var(--accent-primary);
  flex-shrink: 0;
}

.ws-village {
  font-size: var(--text-base);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
}

.ws-current-label {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  margin-left: auto;
}

.ws-current-hour {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  opacity: 0.6;
}

.ws-body {
  padding: 0 var(--space-5) var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

/* Event chips */

.ws-events {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.ws-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  background: color-mix(in srgb, var(--accent-text-muted) 8%, transparent);
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text);
}

.dry-chip {
  color: var(--accent-text-muted);
  background: color-mix(in srgb, var(--accent-text-muted) 6%, transparent);
}
.rain-chip {
  color: var(--color-sky-500, #3b82c4);
  background: color-mix(in srgb, var(--color-sky-400, #5aa9e6) 14%, transparent);
}
.rainbow-chip {
  color: var(--color-rose-500, #d94a6f);
  background: color-mix(in srgb, var(--color-rose-400, #f3a8b8) 14%, transparent);
}
.meteor-chip {
  color: var(--color-gold-500, #c28a29);
  background: color-mix(in srgb, var(--color-gold-400, #e8c76e) 18%, transparent);
}

.countdown-inline {
  font-weight: var(--weight-bold);
  font-variant-numeric: tabular-nums;
  color: var(--accent-text);
}

/* Hourly strip */

.ws-timeline {
  display: grid;
  grid-template-columns: repeat(24, 1fr);
  /* No gap — cells butt up against each other to form a segmented bar.
     Rounded corners are applied only to the first and last cell below. */
}

.ws-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1;
  background: color-mix(in srgb, var(--accent-text-muted) 8%, transparent);
  color: var(--accent-text-muted);
  position: relative;
}

.ws-cell:first-child {
  border-top-left-radius: var(--radius-sm);
  border-bottom-left-radius: var(--radius-sm);
}

.ws-cell:last-child {
  border-top-right-radius: var(--radius-sm);
  border-bottom-right-radius: var(--radius-sm);
}

.ws-cell.fine {
  background: color-mix(in srgb, var(--color-gold-400, #e8c76e) 22%, transparent);
  color: color-mix(in srgb, var(--color-gold-500, #c28a29) 90%, var(--accent-text));
}
.ws-cell.cloud {
  background: color-mix(in srgb, var(--accent-text-muted) 18%, transparent);
  color: var(--accent-text-muted);
}
.ws-cell.rain {
  background: color-mix(in srgb, var(--color-sky-400, #5aa9e6) 25%, transparent);
  color: color-mix(in srgb, var(--color-sky-500, #3b82c4) 90%, var(--accent-text));
}

.ws-cell.now {
  outline: 1.5px solid var(--accent-primary);
  outline-offset: 1px;
  transform: scale(1.08);
  z-index: 1;
}
</style>
