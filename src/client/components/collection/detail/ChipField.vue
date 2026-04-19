<script setup lang="ts">
/** Labeled chip row — used for color/theme/material lists that don't
 *  fit the two-column dl grammar. Leading label column approximately
 *  aligns with the dl's `dt` column so chip fields read as extensions
 *  of the same grid. Chips come in via the default slot so the caller
 *  can mix `ColorPill`, `ThemePill`, or arbitrary content. */
defineProps<{
	label: string;
}>();
</script>

<template>
  <div class="chip-field">
    <span class="chip-field-label">{{ label }}</span>
    <div class="chip-row">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.chip-field {
  display: flex;
  align-items: flex-start;
  gap: var(--space-5);
  margin-top: var(--space-2);
  font-size: var(--text-sm);
}

.chip-field-label {
  min-width: 5rem;
  color: var(--accent-text-muted);
  font-weight: var(--weight-medium);
}

.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  flex: 1;
  min-width: 0;
}
</style>
