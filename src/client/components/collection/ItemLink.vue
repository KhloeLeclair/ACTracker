<script setup lang="ts">
import { buildItemImageUrl, itemImageUrl } from "@shared/item-image";
import { computed } from "vue";
import { useItemDetailStore } from "@/stores/itemDetail";

/** A cross-item link for use inside detail modals. Renders a small inline
 *  icon + name that, when clicked, drills into the target item's detail
 *  card by pushing `?item=<id>` onto the URL. The global detail store
 *  watches that query and resolves the target through the items cache,
 *  falling back to a batched fetch only when uncached. */
const props = defineProps<{
	/** Catalog item id (e.g. `song-7665`). Null when the source data
	 *  couldn't be resolved to a catalog entry — renders as plain text. */
	id: string | null;
	/** Display name. Always rendered, link or not. */
	name: string;
	/** CDN image key captured at import time so the inline icon paints
	 *  without waiting for the fetch. */
	image?: string | null;
	/** Optional variation suffix shown after the name (e.g. "Light blue"). */
	variation?: string | null;
}>();

const itemDetail = useItemDetailStore();

const category = computed(() => {
	if (!props.id) return "";
	const dash = props.id.indexOf("-");
	return dash > 0 ? props.id.slice(0, dash) : "";
});

// Shim just enough of the GameItem shape so itemImageUrl can pick the
// right CDN subdir without us needing the full item in hand.
const imageUrl = computed(() => {
	if (!props.image || !category.value) return null;
	return itemImageUrl({ image: props.image, category: category.value, data: null });
});

// ItemLink only carries name + image keys, not the full `data` blob.
// Recipe badges distinguish DIY vs cooking via `recipe_category`, but
// we don't have that here — fall back to the generic DIY badge for any
// linked recipe. (Recipes rarely appear as linked materials anyway;
// this is the "crafted from another recipe" case.)
const badgeUrl = computed(() => {
	if (category.value !== "recipe") return null;
	return buildItemImageUrl("FtrIcon/DIYRecipe");
});

function handleClick(e: MouseEvent) {
	if (!props.id) return;
	e.preventDefault();
	itemDetail.openById(props.id);
}
</script>

<template>
  <span class="item-link-wrap">
    <button
      v-if="id"
      type="button"
      class="item-link"
      @click="handleClick"
    >
      <span v-if="imageUrl" class="item-link-icon-wrap">
        <img :src="imageUrl" :alt="name" class="item-link-icon" loading="lazy" />
        <img
          v-if="badgeUrl"
          :src="badgeUrl"
          alt=""
          aria-hidden="true"
          class="item-link-badge"
        />
      </span>
      <span class="item-link-name">{{ name }}</span>
    </button>
    <span v-else class="item-link-plain">{{ name }}</span>
    <span v-if="variation" class="item-link-variation">({{ variation }})</span>
  </span>
</template>

<style scoped>
.item-link-wrap {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

/* Rendered as a button rather than an <a> because the click is a
 * drill-down (pushes on the store's nav stack) rather than a URL change.
 * Keeping visual parity with a link style so users still read it as
 * clickable. */
.item-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: 0;
  background: none;
  border: none;
  font: inherit;
  color: var(--accent-primary);
  cursor: pointer;
  border-bottom: 1px dotted color-mix(in srgb, var(--accent-primary) 50%, transparent);
  line-height: 1.3;
}

.item-link:hover {
  border-bottom-style: solid;
}

.item-link-icon-wrap {
  position: relative;
  display: inline-block;
  line-height: 0;
  flex-shrink: 0;
}

.item-link-icon {
  width: 20px;
  height: 20px;
  object-fit: contain;
  image-rendering: pixelated;
}

.item-link-badge {
  position: absolute;
  right: -4px;
  bottom: -4px;
  width: 10px;
  height: 10px;
  object-fit: contain;
  image-rendering: pixelated;
  pointer-events: none;
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.35));
}

.item-link-name {
  /* Name sits on the same baseline as the icon without the icon stretching
   * the line box. */
  display: inline-block;
}

.item-link-plain {
  color: var(--accent-text);
}

.item-link-variation {
  color: var(--accent-text-muted);
  font-size: var(--text-sm);
}
</style>
