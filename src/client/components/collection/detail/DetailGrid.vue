<script setup lang="ts">
/** Two-column label/value grid used across every detail tab. Children
 *  should be `DetailField` components (or raw `<dt>`/`<dd>` pairs) — the
 *  grid itself owns the spacing, font, and color tokens so individual
 *  tabs don't need to redeclare them. */
</script>

<template>
  <dl class="data-grid">
    <slot />
  </dl>
</template>

<style scoped>
.data-grid {
  display: grid;
  grid-template-columns: max-content 1fr max-content 1fr;
  gap: var(--space-2) var(--space-5);
  margin: 0;
  font-size: var(--text-sm);
}

.data-grid :deep(dt) {
  color: var(--accent-text-muted);
  font-weight: var(--weight-medium);
}

.data-grid :deep(dd) {
  margin: 0;
  color: var(--accent-text);
}

.data-grid :deep(.note) {
  color: var(--accent-text-muted);
  font-size: var(--text-xs);
}

/* Single-column fallback for narrow viewports — the four-column grid
 * becomes claustrophobic under ~460px. */
@media (max-width: 460px) {
  .data-grid {
    grid-template-columns: max-content 1fr;
  }
}
</style>
