<script setup lang="ts">
import type { Village } from "@shared/types";
import { type DayForecast, Pattern, PatternKind, Weather } from "@shared/weather";
import {
	Cloud,
	CloudDrizzle,
	CloudRain,
	CloudSun,
	Rainbow as RainbowIcon,
	Sparkles,
	Sun,
} from "lucide-vue-next";
import { computed, toRef } from "vue";
import { useVillageWeather } from "@/composables/useVillageWeather";
import { formatRange as formatHourRange, formatTime } from "@/lib/time-format";

const props = defineProps<{
	village: Village;
}>();

const villageRef = toRef(() => props.village);
const {
	hasSeed,
	isSelectedToday,
	forecast,
	weekForecast,
	meteors,
	selectedDay,
	currentHour,
	displayWeather,
	countdownText,
	selectDay,
} = useVillageWeather(() => villageRef.value);

// ── Helpers (weather rendering) ──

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

function patternLabel(p: Pattern): string {
	return Pattern[p].replace(/\d+$/, "");
}

/** Pick a single representative icon for an entire day based on its pattern
 *  kind. Used in the multi-day strip cells. */
function dayIcon(kind: PatternKind) {
	switch (kind) {
		case PatternKind.Fine:
			return Sun;
		case PatternKind.FineCloud:
		case PatternKind.CloudFine:
			return CloudSun;
		case PatternKind.Cloud:
			return Cloud;
		case PatternKind.FineRain:
		case PatternKind.RainCloud:
			return CloudRain;
		case PatternKind.Rain:
		case PatternKind.CloudRain:
			return CloudDrizzle;
		case PatternKind.EventDay:
			return Sun;
		default:
			return Cloud;
	}
}

function dayClass(kind: PatternKind): string {
	if (kind === PatternKind.Rain || kind === PatternKind.CloudRain) return "rain";
	if (kind === PatternKind.Cloud) return "cloud";
	return "fine";
}

function formatDayLabel(d: DayForecast, index: number): string {
	if (index === 0) return "Today";
	const date = new Date(d.year, d.month - 1, d.day);
	return date.toLocaleDateString(undefined, { weekday: "short" });
}

/** Collapse a sorted array of hours into contiguous ranges. */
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
	const f = forecast.value;
	if (!f?.hasRain) return [];
	return hourRanges(f.rainHours);
});

const totalMeteors = computed(() => meteors.value.reduce((sum, m) => sum + m.starCount, 0));

const firstMeteorText = computed(() => {
	const first = meteors.value[0];
	if (!first) return null;
	return formatTime(first.hour, first.minute);
});

function dayKey(d: { year: number; month: number; day: number }) {
	return `${d.year}-${d.month}-${d.day}`;
}
</script>

<template>
  <div v-if="hasSeed && forecast" class="weather-display">
    <div class="weather-header">
      <h2 class="subsection-title">{{ isSelectedToday ? 'Today' : 'Forecast' }}</h2>
      <span class="weather-pattern-badge">{{ patternLabel(forecast.pattern) }}</span>
    </div>

    <!-- Summary row -->
    <div class="weather-summary">
      <div class="weather-current">
        <component :is="weatherIcon(displayWeather)" :size="36" class="current-icon" />
        <div class="current-text">
          <span class="current-label">{{ weatherLabel(displayWeather) }}</span>
          <span class="current-hour text-meta">
            {{ isSelectedToday ? formatTime(currentHour, 0) : 'noon' }}
          </span>
        </div>
      </div>

      <div class="weather-events">
        <div v-if="rainRanges.length > 0" class="event-chip rain-chip">
          <CloudRain :size="14" />
          <span>Rain {{ rainRanges.map(formatRange).join(', ') }}</span>
        </div>
        <div v-else class="event-chip dry-chip">
          <Sun :size="14" />
          <span>No rain</span>
        </div>

        <div v-if="forecast.rainbow" class="event-chip rainbow-chip">
          <RainbowIcon :size="14" />
          <span>
            {{ forecast.rainbow.count === 2 ? 'Double rainbow' : 'Rainbow' }}
            around {{ formatTime(forecast.rainbow.hour, 0) }}
          </span>
        </div>

        <div v-if="forecast.canHaveMeteors" class="event-chip meteor-chip">
          <Sparkles :size="14" />
          <span>
            {{ forecast.meteorShowerType === 'heavy' ? 'Heavy' : 'Light' }} meteor shower ·
            ~{{ totalMeteors }} stars<template v-if="countdownText">
              · next in <span class="countdown-inline">{{ countdownText }}</span></template><template v-else-if="firstMeteorText && !isSelectedToday">
              · starts {{ firstMeteorText }}</template>
          </span>
        </div>
      </div>
    </div>

    <!-- Hourly timeline for the selected day -->
    <div class="hourly-wrap">
      <div class="hourly-timeline">
        <div
          v-for="(w, h) in forecast.hourlyWeather"
          :key="h"
          class="hourly-cell"
          :class="[weatherClass(w), { now: isSelectedToday && h === currentHour }]"
          :title="`${formatTime(h, 0)}: ${weatherLabel(w)}`"
        >
          <component :is="weatherIcon(w)" :size="12" />
        </div>
      </div>
      <div class="hourly-labels">
        <span>12 AM</span>
        <span>6 AM</span>
        <span>12 PM</span>
        <span>6 PM</span>
        <span>12 AM</span>
      </div>
    </div>

    <!-- 7-day strip -->
    <div class="week-strip">
      <button
        v-for="(d, i) in weekForecast"
        :key="dayKey(d)"
        type="button"
        class="day-cell"
        :class="[
          dayClass(d.patternKind),
          {
            selected: dayKey(selectedDay) === dayKey(d),
            today: i === 0,
          },
        ]"
        @click="selectDay({ year: d.year, month: d.month, day: d.day })"
      >
        <span class="day-label">{{ formatDayLabel(d, i) }}</span>
        <component :is="dayIcon(d.patternKind)" :size="20" class="day-icon" />
        <div class="day-badges">
          <CloudRain v-if="d.hasRain" :size="10" class="badge-rain" />
          <RainbowIcon v-if="d.rainbow" :size="10" class="badge-rainbow" />
          <Sparkles v-if="d.canHaveMeteors" :size="10" class="badge-meteor" />
        </div>
      </button>
    </div>
  </div>
</template>

<style scoped>
.weather-display {
  background: var(--accent-surface);
  border-radius: 0.9rem 1.1rem 1rem 1.2rem / 1.1rem 0.9rem 1.2rem 1rem;
  filter: drop-shadow(0 2px 8px rgba(107, 79, 46, 0.08));
  padding: 1.1rem var(--space-7) var(--space-6);
  margin-bottom: var(--space-8);
}

.weather-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: var(--space-5);
}

.weather-header h2 {
  /* Decorative uppercase accent heading, sizing from .subsection-title */
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-primary);
  margin: 0;
}

.weather-pattern-badge {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  background: color-mix(in srgb, var(--accent-text-muted) 10%, transparent);
  padding: 0.15rem var(--space-3);
  border-radius: var(--radius-sm);
}

/* ── Summary row ── */

.weather-summary {
  display: flex;
  align-items: center;
  gap: var(--space-6);
  margin-bottom: var(--space-5);
}

.weather-current {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  flex-shrink: 0;
}

.current-icon {
  color: var(--accent-primary);
}

.current-text {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}

.current-label {
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
  color: var(--accent-text);
}


.weather-events {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  flex: 1;
}

.event-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-3);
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

/* ── Hourly timeline ── */

.hourly-wrap {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin-bottom: var(--space-5);
}

.hourly-timeline {
  display: grid;
  grid-template-columns: repeat(24, 1fr);
  gap: 2px;
}

.hourly-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1;
  border-radius: var(--radius-sm);
  color: var(--accent-text-muted);
  position: relative;
}

.hourly-cell.fine {
  background: color-mix(in srgb, var(--color-gold-400, #e8c76e) 18%, transparent);
  color: color-mix(in srgb, var(--color-gold-500, #c28a29) 90%, var(--accent-text));
}

.hourly-cell.cloud {
  background: color-mix(in srgb, var(--accent-text-muted) 15%, transparent);
  color: var(--accent-text-muted);
}

.hourly-cell.rain {
  background: color-mix(in srgb, var(--color-sky-400, #5aa9e6) 22%, transparent);
  color: color-mix(in srgb, var(--color-sky-500, #3b82c4) 90%, var(--accent-text));
}

.hourly-cell.now {
  outline: 2px solid var(--accent-primary);
  outline-offset: 1px;
  transform: scale(1.1);
  z-index: 1;
}

.hourly-labels {
  display: flex;
  justify-content: space-between;
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  padding: 0 0.1rem;
}

/* ── 7-day strip ── */

.week-strip {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: var(--space-2);
}

.day-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-3) var(--space-2) var(--space-2);
  border: 1.5px solid transparent;
  background: color-mix(in srgb, var(--accent-text-muted) 6%, transparent);
  border-radius: var(--radius-md);
  cursor: pointer;
  font-family: var(--font-sans);
  transition: transform 0.15s, border-color 0.15s, background 0.15s;
}

.day-cell:hover {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--accent-primary) 30%, transparent);
}

.day-cell.fine {
  background: color-mix(in srgb, var(--color-gold-400, #e8c76e) 10%, transparent);
}
.day-cell.cloud {
  background: color-mix(in srgb, var(--accent-text-muted) 12%, transparent);
}
.day-cell.rain {
  background: color-mix(in srgb, var(--color-sky-400, #5aa9e6) 14%, transparent);
}

.day-cell.selected {
  border-color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 12%, var(--accent-surface));
}

.day-cell.today .day-label {
  color: var(--accent-primary);
  font-weight: var(--weight-bold);
}

.day-label {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.day-icon {
  color: var(--accent-text);
}

.day-cell.fine .day-icon {
  color: color-mix(in srgb, var(--color-gold-500, #c28a29) 95%, var(--accent-text));
}
.day-cell.rain .day-icon {
  color: color-mix(in srgb, var(--color-sky-500, #3b82c4) 95%, var(--accent-text));
}
.day-cell.cloud .day-icon {
  color: var(--accent-text-muted);
}

.day-badges {
  display: flex;
  gap: 2px;
  min-height: 12px;
}

.badge-rain { color: var(--color-sky-500, #3b82c4); }
.badge-rainbow { color: var(--color-rose-500, #d94a6f); }
.badge-meteor { color: var(--color-gold-500, #c28a29); }
</style>
