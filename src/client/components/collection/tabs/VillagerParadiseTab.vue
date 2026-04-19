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
	variation?: string | null;
}

interface Paradise {
	request: string | null;
	thought_bubble: string | null;
	song: ItemRef | null;
	furniture: ItemRef[];
}

const paradise = computed(() => (data.value.paradise as Paradise | null) ?? null);
</script>

<template>
  <div class="villager-paradise">
    <section v-if="paradise" class="paradise">
      <div v-if="paradise.request" class="request-title">{{ paradise.request }}</div>
      <blockquote v-if="paradise.thought_bubble" class="thought">
        {{ paradise.thought_bubble }}
      </blockquote>
      <dl v-if="paradise.song">
        <dt>Theme Song</dt>
        <dd>
          <ItemLink :id="paradise.song.id" :name="paradise.song.name" :image="paradise.song.image" />
        </dd>
      </dl>
      <div v-if="paradise.furniture.length" class="furniture-list">
        <h4>Requested Furniture</h4>
        <ul>
          <li v-for="(f, idx) in paradise.furniture" :key="`${f.id ?? f.name}-${idx}`">
            <ItemLink :id="f.id" :name="f.name" :image="f.image" :variation="f.variation" />
          </li>
        </ul>
      </div>
    </section>
    <p v-else class="empty">No Paradise Planning data for this villager.</p>
  </div>
</template>

<style scoped>
.villager-paradise {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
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

.paradise .request-title {
  font-weight: var(--weight-semibold);
  font-size: var(--text-base);
  margin-bottom: var(--space-3);
  color: var(--accent-text);
}
.paradise .thought {
  margin: 0 0 var(--space-4);
  padding: var(--space-3) var(--space-4);
  background: color-mix(in srgb, var(--accent-primary) 4%, transparent);
  border-left: 2px solid var(--accent-primary);
  border-radius: var(--radius-blob-xs);
  font-style: italic;
  color: var(--accent-text);
  font-size: var(--text-sm);
}
.paradise .furniture-list {
  margin-top: var(--space-4);
}
.paradise .furniture-list h4 {
  margin: 0 0 var(--space-2);
  font-size: var(--text-sm);
  color: var(--accent-text-muted);
  font-weight: var(--weight-medium);
}
.paradise .furniture-list ul {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.empty {
  color: var(--accent-text-muted);
  font-size: var(--text-sm);
  font-style: italic;
}
</style>
