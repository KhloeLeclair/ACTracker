<script setup lang="ts">
import type { GameItem } from "@shared/types";
import { computed } from "vue";
import ItemLink from "../ItemLink.vue";

const props = defineProps<{ item: GameItem }>();
const data = computed(() => (props.item.data ?? {}) as Record<string, unknown>);

interface ItemRef {
	id: string | null;
	name: string;
	image: string | null;
}

interface HouseInfo {
	wallpaper: ItemRef | null;
	flooring: ItemRef | null;
	music: ItemRef | null;
	music_note: string | null;
	interior_url: string | null;
	exterior_url: string | null;
}

const house = computed(() => (data.value.house as HouseInfo | undefined) ?? null);

const hasImages = computed(() => Boolean(house.value?.interior_url || house.value?.exterior_url));
const hasDecor = computed(() =>
	Boolean(
		house.value?.wallpaper?.name || house.value?.flooring?.name || house.value?.music?.name,
	),
);
</script>

<template>
  <div class="villager-house">
    <div v-if="hasImages" class="house-images">
      <figure v-if="house?.exterior_url">
        <img :src="house.exterior_url" :alt="`${item.name}'s house exterior`" loading="lazy" />
        <figcaption>Exterior</figcaption>
      </figure>
      <figure v-if="house?.interior_url">
        <img :src="house.interior_url" :alt="`${item.name}'s house interior`" loading="lazy" />
        <figcaption>Interior</figcaption>
      </figure>
    </div>

    <section v-if="hasDecor" class="house-decor">
      <h3>Decor</h3>
      <dl>
        <template v-if="house?.wallpaper?.name">
          <dt>Wallpaper</dt>
          <dd>
            <ItemLink
              :id="house.wallpaper.id"
              :name="house.wallpaper.name"
              :image="house.wallpaper.image"
            />
          </dd>
        </template>
        <template v-if="house?.flooring?.name">
          <dt>Flooring</dt>
          <dd>
            <ItemLink
              :id="house.flooring.id"
              :name="house.flooring.name"
              :image="house.flooring.image"
            />
          </dd>
        </template>
        <template v-if="house?.music?.name">
          <dt>Music</dt>
          <dd>
            <ItemLink :id="house.music.id" :name="house.music.name" :image="house.music.image" />
            <template v-if="house.music_note">
              <span class="muted">— {{ house.music_note }}</span>
            </template>
          </dd>
        </template>
      </dl>
    </section>
  </div>
</template>

<style scoped>
.villager-house {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

/* Interior + exterior screenshots are the main attraction on this tab —
 * render them larger than the Profile-tab version had them and side by
 * side on wide screens. */
.house-images {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-5);
}

.house-images figure {
  margin: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
}

.house-images img {
  width: 100%;
  height: auto;
  border-radius: var(--radius-blob-md);
  border: 1px solid color-mix(in srgb, var(--accent-primary) 15%, transparent);
  background: color-mix(in srgb, var(--accent-primary) 4%, transparent);
}

.house-images figcaption {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
}

.house-decor h3 {
  margin: 0 0 var(--space-3);
  font-size: var(--text-base);
  font-weight: var(--weight-bold);
  color: var(--accent-text);
}

dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: var(--space-2) var(--space-5);
  margin: 0;
  font-size: var(--text-sm);
}

dt {
  color: var(--accent-text-muted);
  font-weight: var(--weight-medium);
}

dd {
  margin: 0;
  color: var(--accent-text);
}

.muted {
  color: var(--accent-text-muted);
}

@media (max-width: 560px) {
  .house-images {
    grid-template-columns: 1fr;
  }
}
</style>
