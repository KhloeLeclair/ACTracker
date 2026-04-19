<script setup lang="ts">
/** Plain text pill for non-color tags — themes, styles, concepts,
 *  material labels. Mirrors `ColorPill` styling so runs of pills look
 *  consistent across tabs, minus the inline swatch. */
defineProps<{
	label: string | number;
}>();
</script>

<template>
  <span class="theme-pill">{{ label }}</span>
</template>

<style scoped>
.theme-pill {
  display: inline-flex;
  align-items: center;
  padding: var(--space-1) var(--space-3);
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
  border-radius: 999px;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
  text-transform: capitalize;
}
</style>
