<script setup lang="ts">
/** One titled block inside a detail tab (e.g. "Details", "Notes",
 *  "Description"). Owns the `<h3>` heading + section wrapper so every
 *  tab uses the same font/spacing tokens. Pass `title` for the heading
 *  or supply a custom one via the `#title` slot. */
defineProps<{
	title?: string;
}>();
</script>

<template>
  <section class="detail-section">
    <h3 v-if="$slots.title || title">
      <slot name="title">{{ title }}</slot>
    </h3>
    <slot />
  </section>
</template>

<style scoped>
.detail-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.detail-section h3 {
  margin: 0;
  font-size: var(--text-base);
  font-weight: var(--weight-bold);
  color: var(--accent-text);
}
</style>
