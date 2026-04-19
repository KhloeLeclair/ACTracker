<script setup lang="ts">
/** Drop-in replacement for `<img :src="itemImageUrl(item)">` that wraps
*  the image in a relatively-positioned span so we can stack decorator
*  icons on top. Today the only decorator is the DIY/Cooking recipe badge,
*  which makes recipes distinguishable from the items they craft in mixed
*  category views (search, tag panels, dashboards). More badge kinds can
*  piggyback the same wrapper later without touching every consumer. */
import { buildItemImageUrl, itemImageUrl } from "@shared/item-image";
import type { GameItem, ItemCategory } from "@shared/types";
import { computed } from "vue";

const props = defineProps<{
	item: { category?: ItemCategory | string; image?: string | null; data?: Record<string, unknown> | null; name?: string } | GameItem | null | undefined;
	alt?: string;
	/** Class forwarded to the inner <img> so existing sizing rules (e.g.
	*  `.item-card-icon { width: 48px; height: 48px }`) keep working
	*  unchanged. */
	imgClass?: string | string[] | Record<string, boolean>;
	/** Hide the recipe badge — useful on the recipe's own detail page
	*  where the badge is redundant. */
	noBadge?: boolean;
}>();

const src = computed(() => itemImageUrl(props.item ?? null));

// RecipeCategory enum: 1 = savory, 2 = sweet (both cooking); everything
// else is a standard DIY recipe. Fall back to DIY if the field is missing.
const badgeUrl = computed(() => {
	if (props.noBadge) return null;
	if (!props.item || props.item.category !== "recipe") return null;
	const rc = (props.item.data as { recipe_category?: number | null } | null | undefined)?.recipe_category;
	const isCooking = rc === 1 || rc === 2;
	const key = isCooking ? "FtrIcon/CookingRecipe" : "FtrIcon/DIYRecipe";
	return buildItemImageUrl(key);
});
</script>

<template>
	<span v-if="src" class="item-image-wrap">
		<img :src="src" :alt="alt ?? item?.name ?? ''" :class="imgClass" loading="lazy" />
		<img
		v-if="badgeUrl"
		:src="badgeUrl"
		alt=""
		aria-hidden="true"
		class="item-image-badge"
		/>
	</span>
</template>

<style scoped>
.item-image-wrap {
	display: inline-block;
	position: relative;
	line-height: 0;
	flex-shrink: 0;
}

/* Corner decorator. Sized as a fraction of the wrapper so it scales with
* the base image — a 48px icon gets a ~16px badge, a 64px icon a ~21px
* badge, etc. Positioned bottom-right so it doesn't cover the body of
* most furniture silhouettes (which tend to be center-weighted). */
.item-image-badge {
	position: absolute;
	right: -25%;
	bottom: -25%;
	object-fit: contain;
	pointer-events: none;
	user-select: none;
	filter: drop-shadow(0 0 5px var(--accent-bg));
}
</style>
