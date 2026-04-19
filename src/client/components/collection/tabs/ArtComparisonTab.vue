<script setup lang="ts">
import type { GameItem } from "@shared/types";
import { computed } from "vue";

const props = defineProps<{ item: GameItem }>();
const data = computed(() => (props.item.data ?? {}) as Record<string, unknown>);

interface ArtInfo {
	description: string | null;
	image_url: string | null;
	texture_url: string | null;
}

const realInfo = computed(() => (data.value.real_info as ArtInfo | undefined) ?? null);
const fakeInfo = computed(() => (data.value.fake_info as ArtInfo | undefined) ?? null);

/** Prefer high-res textures for paintings, fall back to icon for
 *  sculptures which don't carry a separate texture asset. */
const realImage = computed(() => realInfo.value?.texture_url || realInfo.value?.image_url || null);
const fakeImage = computed(() => fakeInfo.value?.texture_url || fakeInfo.value?.image_url || null);

const hasFake = computed(() => Boolean(data.value.has_fake) && fakeInfo.value);
const fakeDescription = computed(() => fakeInfo.value?.description || null);
</script>

<template>
  <div class="art-comparison">
    <!-- Side-by-side images. Two figures at equal width so the user
         can eyeball differences without reading anything; real on the
         left, fake on the right with a danger-tinted border. -->
    <div class="images" :class="{ 'has-fake': hasFake }">
      <figure v-if="realImage" class="image real">
        <img :src="realImage" :alt="`${item.name} — real`" loading="lazy" />
        <figcaption>Real</figcaption>
      </figure>
      <figure v-if="hasFake && fakeImage" class="image fake">
        <img :src="fakeImage" :alt="`${item.name} — forgery`" loading="lazy" />
        <figcaption>Forgery</figcaption>
      </figure>
    </div>

    <!-- Forgery-spotting tip, rendered below the images as a highlighted
         callout so it reads as the "action item" of this tab. -->
    <section v-if="hasFake && fakeDescription" class="forgery-tip">
      <h3>How to spot the forgery</h3>
      <p>{{ fakeDescription }}</p>
    </section>

    <p v-else-if="!hasFake" class="no-fake">
      No known forgery for this piece.
    </p>
  </div>
</template>

<style scoped>
.art-comparison {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

/* When there's no fake, the single real image centers in the grid
 * cell so the layout doesn't lose balance. */
.images {
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--space-5);
  justify-items: center;
}

.images.has-fake {
  grid-template-columns: 1fr 1fr;
  justify-items: stretch;
}

.image {
  margin: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-4);
  background: color-mix(in srgb, var(--accent-primary) 5%, transparent);
  border: 1px solid color-mix(in srgb, var(--accent-primary) 14%, transparent);
  border-radius: var(--radius-blob-xs);
}

.image.fake {
  background: color-mix(in srgb, var(--accent-danger, #c66) 6%, transparent);
  border-color: color-mix(in srgb, var(--accent-danger, #c66) 32%, transparent);
}

.image img {
  display: block;
  width: 100%;
  height: auto;
  max-width: 100%;
  image-rendering: pixelated;
}

.image figcaption {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  color: var(--accent-text);
}

.image.fake figcaption {
  color: var(--accent-danger, #c66);
}

.forgery-tip {
  padding: var(--space-4) var(--space-5);
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
  border-left: 3px solid var(--accent-primary);
  border-radius: var(--radius-blob-xs);
}

.forgery-tip h3 {
  margin: 0 0 var(--space-2);
  font-size: var(--text-base);
  font-weight: var(--weight-bold);
  color: var(--accent-text);
}

.forgery-tip p {
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.55;
  color: var(--accent-text);
}

.no-fake {
  margin: 0;
  padding: var(--space-4);
  text-align: center;
  font-size: var(--text-sm);
  font-style: italic;
  color: var(--accent-text-muted);
}

@media (max-width: 560px) {
  .images.has-fake {
    grid-template-columns: 1fr;
  }
}
</style>
