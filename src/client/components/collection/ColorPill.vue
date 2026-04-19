<script setup lang="ts">
import { computed } from "vue";

/** A single-color chip with an inline swatch. Shared across every detail
 *  tab that displays color tags (villager favorites, critter colors, and
 *  eventually clothing/interior/furniture). Rendered as a span for now;
 *  when we add a "click a color to search all items of that color" flow
 *  this can be upgraded to a `<router-link>` or button without touching
 *  the call sites. */
const props = defineProps<{
	color: string;
}>();

/** Canonical hex (or gradient) for each AC:NH color tag. Values match
 *  the named palette Nintendo uses in HHA color tags — sourced from the
 *  game's own color groupings rather than invented. Unknown colors fall
 *  back to a neutral so the pill still renders something. */
const COLOR_SWATCHES: Record<string, string> = {
	aqua: "#4bc4d3",
	beige: "#d4c19c",
	black: "#2b2b2b",
	blue: "#3e7fd6",
	brown: "#8b5a2b",
	colorful: "linear-gradient(90deg, #ff5a5a, #ffce5a, #5affb0, #5a8dff, #c85aff)",
	gray: "#888",
	green: "#4caa55",
	orange: "#f08b3c",
	pink: "#f285b5",
	purple: "#9455c9",
	red: "#d94848",
	white: "#f4f4f4",
	yellow: "#eac738",
};

const swatchBg = computed(
	() => COLOR_SWATCHES[props.color.toLowerCase()] ?? "var(--accent-text-muted)",
);
</script>

<template>
  <span class="color-pill">
    <span class="color-swatch" :style="{ background: swatchBg }" />
    {{ color }}
  </span>
</template>

<style scoped>
.color-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-3);
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
  border-radius: 999px;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
}

.color-swatch {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--accent-text) 25%, transparent);
  flex-shrink: 0;
}
</style>
