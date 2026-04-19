<script setup lang="ts">
import { Package } from "lucide-vue-next";
import { computed, ref } from "vue";
import { itemImageUrl } from "@shared/item-image";
import type { CategoryNode } from "@/lib/collection-tree";

/** A large rectangular nav tile used on the new Collection root and
 *  branch pages. Renders the node's Lucide icon (falling back to a
 *  generic Package glyph), its label, and an optional item count.
 *
 *  Navigation is handled by the parent via `@click` — the tile itself
 *  is a button so keyboard focus + Enter both work. Parents wrap in
 *  router-links when they want URL-driven nav; for now we use click
 *  handlers that the Collection page translates into router.push
 *  calls. */
const props = defineProps<{
	node: CategoryNode;
	count?: number;
}>();

defineEmits<{
	(e: "click"): void;
}>();

const IconComponent = computed(() => props.node.icon ?? Package);
const imageFailed = ref(false);
const iconImageUrl = computed(() =>
  props.node.iconItem ? itemImageUrl(props.node.iconItem) : null,
);
const showImage = computed(() => !!iconImageUrl.value && !imageFailed.value);
</script>

<template>
  <button type="button" class="category-tile" @click="$emit('click')">
    <span class="category-tile-icon" :class="{ 'is-image': showImage }">
      <img
        v-if="showImage"
        :src="iconImageUrl!"
        :alt="node.label"
        class="category-tile-image"
        @error="imageFailed = true"
      />
      <component v-else :is="IconComponent" :size="32" />
    </span>
    <span class="category-tile-body">
      <span class="category-tile-label">{{ node.label }}</span>
      <span v-if="count != null" class="category-tile-count">{{ count.toLocaleString() }}</span>
    </span>
  </button>
</template>

<style scoped>
.category-tile {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-5) var(--space-6);
  background: var(--accent-surface);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 14%, transparent);
  border-radius: var(--radius-blob-subtle);
  color: var(--accent-text);
  font-family: var(--font-sans);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s, transform 0.15s;
  min-height: 4.5rem;
}

.category-tile:hover {
  border-color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 4%, var(--accent-surface));
  transform: translateY(-1px);
}

.category-tile:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

.category-tile-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 3rem;
  height: 3rem;
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
  border-radius: var(--radius-blob-xs);
  color: var(--accent-primary);
  flex-shrink: 0;
}

.category-tile-icon.is-image {
  background: transparent;
  padding: 0;
}

.category-tile-image {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.category-tile-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  flex: 1;
}

.category-tile-label {
  font-size: var(--text-base);
  font-weight: var(--weight-bold);
  color: var(--accent-text);
  line-height: 1.2;
}

.category-tile-count {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
}
</style>
