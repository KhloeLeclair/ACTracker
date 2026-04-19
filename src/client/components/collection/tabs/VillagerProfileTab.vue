<script setup lang="ts">
import { enumLabel } from "@shared/enums";
import type { GameItem } from "@shared/types";
import { Cake } from "lucide-vue-next";
import { computed } from "vue";
import ColorPill from "../ColorPill.vue";
import ItemLink from "../ItemLink.vue";

const props = defineProps<{ item: GameItem }>();
const data = computed(() => (props.item.data ?? {}) as Record<string, unknown>);

interface ItemRef {
	id: string | null;
	name: string;
	image: string | null;
	variation?: string | null;
}

const MONTH_NAMES = [
	"January", "February", "March", "April", "May", "June",
	"July", "August", "September", "October", "November", "December",
];

const birthday = computed(() => {
	const b = data.value.birthday as { month: number; day: number } | null | undefined;
	if (!b) return null;
	return `${MONTH_NAMES[b.month - 1]} ${b.day}`;
});

const species = computed(() => data.value.species as string | null);
const gender = computed(() => enumLabel("VillagerGender", data.value.gender as number | null));
const personality = computed(() => enumLabel("Personality", data.value.personality as number | null));
const subtype = computed(() => enumLabel("VillagerSubtype", data.value.subtype as number | null));
const sign = computed(() => data.value.sign as string | null);
const hobby = computed(() => enumLabel("Hobby", data.value.hobby as number | null));

const catchphrase = computed(() => data.value.catchphrase as string | null);
const favoriteSaying = computed(() => data.value.favorite_saying as string | null);
const favoriteSong = computed(() => (data.value.favorite_song as ItemRef | null) ?? null);

const styles = computed(() => {
	const raw = (data.value.styles as number[] | undefined) ?? [];
	return raw.map((n) => enumLabel("Style", n)).filter((s): s is string => !!s);
});
const colors = computed(() => (data.value.colors as string[] | undefined) ?? []);

const defaultClothing = computed(() => (data.value.default_clothing as ItemRef | null) ?? null);
const umbrella = computed(() => (data.value.umbrella as ItemRef | null) ?? null);

const photo = computed(() => (data.value.photo as ItemRef | null) ?? null);
const poster = computed(() => (data.value.poster as ItemRef | null) ?? null);
</script>

<template>
  <div class="villager-profile">
    <!-- Identity strip: compact one-liner of game-mechanic facts -->
    <section class="identity-strip">
      <span v-if="personality" class="chip personality">
        {{ personality }}<template v-if="subtype"> ({{ subtype }})</template>
      </span>
      <span v-if="species" class="chip">{{ species }}</span>
      <span v-if="gender" class="chip">{{ gender }}</span>
      <span v-if="sign" class="chip">{{ sign }}</span>
      <span v-if="birthday" class="chip birthday">
        <Cake :size="12" />
        {{ birthday }}
      </span>
      <span v-if="hobby" class="chip hobby">{{ hobby }}</span>
    </section>

    <!-- Quote / favorite saying — treated as a highlight block -->
    <blockquote v-if="favoriteSaying" class="quote">
      {{ favoriteSaying }}
    </blockquote>

    <!-- Favorites: clothing styles + colors (for the gift helper later) -->
    <section v-if="styles.length || colors.length || favoriteSong" class="favorites">
      <h3>Favorites</h3>
      <dl>
        <template v-if="styles.length">
          <dt>Styles</dt>
          <dd class="chip-row">
            <span v-for="s in styles" :key="s" class="pill">{{ s }}</span>
          </dd>
        </template>
        <template v-if="colors.length">
          <dt>Colors</dt>
          <dd class="chip-row">
            <ColorPill v-for="c in colors" :key="c" :color="c" />
          </dd>
        </template>
        <template v-if="favoriteSong">
          <dt>Song</dt>
          <dd>
            <ItemLink :id="favoriteSong.id" :name="favoriteSong.name" :image="favoriteSong.image" />
          </dd>
        </template>
        <template v-if="catchphrase">
          <dt>Catchphrase</dt>
          <dd class="catchphrase">"{{ catchphrase }}"</dd>
        </template>
      </dl>
    </section>

    <!-- Default outfit + umbrella -->
    <section v-if="defaultClothing || umbrella" class="defaults">
      <h3>Default Look</h3>
      <dl>
        <template v-if="defaultClothing">
          <dt>Clothing</dt>
          <dd>
            <ItemLink
              :id="defaultClothing.id"
              :name="defaultClothing.name"
              :image="defaultClothing.image"
              :variation="defaultClothing.variation"
            />
          </dd>
        </template>
        <template v-if="umbrella">
          <dt>Umbrella</dt>
          <dd>
            <ItemLink :id="umbrella.id" :name="umbrella.name" :image="umbrella.image" />
          </dd>
        </template>
      </dl>
    </section>

    <!-- Related items: the villager's reward photo + corresponding poster.
         Both live in their own categories in the catalog so users can jump
         to those detail cards directly. -->
    <section v-if="photo || poster" class="related">
      <h3>Related Items</h3>
      <dl>
        <template v-if="photo">
          <dt>Photo</dt>
          <dd>
            <ItemLink :id="photo.id" :name="photo.name" :image="photo.image" />
          </dd>
        </template>
        <template v-if="poster">
          <dt>Poster</dt>
          <dd>
            <ItemLink :id="poster.id" :name="poster.name" :image="poster.image" />
          </dd>
        </template>
      </dl>
    </section>

  </div>
</template>

<style scoped>
.villager-profile {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

section h3 {
  margin: 0 0 var(--space-3);
  font-size: var(--text-base);
  font-weight: var(--weight-bold);
  color: var(--accent-text);
}

/* Identity strip: horizontal chip row */
.identity-strip {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3);
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--accent-primary) 16%, transparent);
  border-radius: 999px;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
}

.chip.personality {
  background: color-mix(in srgb, var(--accent-primary) 18%, transparent);
  color: var(--accent-text);
  font-weight: var(--weight-semibold);
}

/* Quote block — the villager's wiki "favorite saying" */
.quote {
  margin: 0;
  padding: var(--space-4) var(--space-5);
  background: color-mix(in srgb, var(--accent-primary) 6%, transparent);
  border-left: 3px solid var(--accent-primary);
  border-radius: var(--radius-blob-xs);
  font-style: italic;
  font-size: var(--text-base);
  line-height: 1.5;
  color: var(--accent-text);
}

/* Shared dl grid for the smaller sections */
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

.catchphrase {
  font-style: italic;
}

/* Container for a run of chip-like children (style pills, ColorPills) — flex
 * wraps so long lists don't overflow the dd. */
.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

/* Plain text pill for Styles. ColorPill lives in its own component. */
.pill {
  display: inline-flex;
  align-items: center;
  padding: var(--space-1) var(--space-3);
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
  border-radius: 999px;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
}

.muted {
  color: var(--accent-text-muted);
}
</style>
