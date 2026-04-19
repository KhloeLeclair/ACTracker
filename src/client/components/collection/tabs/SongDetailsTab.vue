<script setup lang="ts">
import { enumLabel } from "@shared/enums";
import { buildItemImageUrl } from "@shared/item-image";
import type { GameItem } from "@shared/types";
import { computed } from "vue";
import ColorPill from "../ColorPill.vue";
import {
	ChipField,
	DetailField,
	DetailGrid,
	DetailPanel,
	DetailSection,
} from "../detail";

const props = defineProps<{ item: GameItem }>();
const data = computed(() => (props.item.data ?? {}) as Record<string, unknown>);

/** Canonical names for the `debut` game codes Nookipedia uses in the
 *  `song` cargo table. Keeps the detail row human-readable. */
const DEBUT_LABELS: Record<string, string> = {
	DNM: "Dōbutsu no Mori",
	AC: "Animal Crossing",
	E_PLUS: "Dōbutsu no Mori e+",
	WW: "Wild World",
	CF: "City Folk",
	NL: "New Leaf",
	WA: "Welcome amiibo",
	NH: "New Horizons",
};

const mood = computed(() => {
	const raw = data.value.mood;
	if (raw == null) return null;
	if (typeof raw === "number") return enumLabel("Mood", raw);
	return raw as string;
});
const composer = computed(() => (data.value.composer as string | null) ?? null);
const label = computed(() => (data.value.label as string | null) ?? null);
const debut = computed(() => {
	const raw = data.value.debut as string | null;
	if (!raw) return null;
	return DEBUT_LABELS[raw] ?? raw;
});
const colors = computed(() => (data.value.colors as string[] | undefined) ?? []);

const buy = computed(
	() => (data.value.buy as { price: number; currency: number; note?: string }[] | undefined) ?? [],
);

interface AudioUrls {
	aircheck: string | null;
	live: string | null;
}
const audio = computed(() => (data.value.audio as AudioUrls | undefined) ?? null);
const hasAudio = computed(() => Boolean(audio.value?.aircheck || audio.value?.live));

/** Album art lives at `Audio/<filename>.png` on our own CDN, as opposed
 *  to the shop icon at `MenuIcon/<filename>.png` that the shell header
 *  already renders. Reusing `buildItemImageUrl` keeps the host and
 *  extension in one place — we just supply the Audio-subdir key. */
const albumArt = computed(() => {
	const filename = data.value.filename as string | null;
	if (!filename) return null;
	return buildItemImageUrl(`Audio/${filename}`);
});

const source = computed(() => {
	const raw = data.value.source as string | null;
	const notes = data.value.source_notes as string | null;
	if (!raw) return null;
	return notes ? `${raw} — ${notes}` : raw;
});
</script>

<template>
  <DetailPanel>
    <DetailSection title="Details">
      <DetailGrid>
        <DetailField v-if="mood" label="Mood">
          <span class="capitalize">{{ mood }}</span>
        </DetailField>
        <DetailField v-if="composer" label="Composer" :value="composer" />
        <DetailField v-if="label" label="Label" :value="label" />
        <DetailField v-if="debut" label="Debut" :value="debut" />
        <DetailField
          v-if="data.sell_price != null"
          label="Sell Price"
          :value="`${(data.sell_price as number).toLocaleString()} Bells`"
        />
        <template v-for="(entry, i) in buy" :key="'buy' + i">
          <DetailField label="Buy">
            {{ entry.price.toLocaleString() }} {{ enumLabel("Currency", entry.currency) ?? "Bells" }}
          </DetailField>
        </template>
        <DetailField
          v-if="data.hha_base != null"
          label="HHA Points"
          :value="data.hha_base as number"
        />
        <DetailField
          v-if="data.catalog != null"
          label="Catalog"
          :value="enumLabel('Catalog', data.catalog as number)"
        />
        <DetailField v-if="source" label="Source" :value="source" />
        <DetailField
          v-if="data.unlocked === false"
          label="Status"
        >
          <span class="note">Locked / unreleased</span>
        </DetailField>
        <DetailField
          v-if="data.version_added"
          label="Added In"
          :value="`v${data.version_added}`"
        />
      </DetailGrid>

      <ChipField v-if="colors.length" label="Colors">
        <ColorPill v-for="c in colors" :key="c" :color="c" />
      </ChipField>
    </DetailSection>

    <!-- Audio previews — the aircheck is the lo-fi radio version, `live`
         is K.K.'s Saturday night performance. Both are FLAC files on
         dodo.ac and are several megabytes each, so we hard-require
         `preload="none"` + user interaction before any network traffic
         happens. Users who open a song detail card are overwhelmingly
         not expecting to sit through audio every time. -->
    <DetailSection v-if="hasAudio" title="Preview">
      <div class="audio-body">
        <img
          v-if="albumArt"
          :src="albumArt"
          :alt="`${item.name} album art`"
          class="album-art"
          loading="lazy"
        />
        <div class="audio-tracks">
          <div v-if="audio?.aircheck" class="audio-row">
            <span class="audio-label">Aircheck</span>
            <audio :src="audio.aircheck" controls preload="none" />
          </div>
          <div v-if="audio?.live" class="audio-row">
            <span class="audio-label">Live</span>
            <audio :src="audio.live" controls preload="none" />
          </div>
        </div>
      </div>
    </DetailSection>
  </DetailPanel>
</template>

<style scoped>
.capitalize {
  text-transform: capitalize;
}

.note {
  color: var(--accent-text-muted);
  font-size: var(--text-xs);
  font-style: italic;
}

.audio-body {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--space-5);
  align-items: center;
}

.album-art {
  width: 8rem;
  height: 8rem;
  object-fit: contain;
  image-rendering: pixelated;
  border-radius: var(--radius-blob-xs);
  background: color-mix(in srgb, var(--accent-primary) 5%, transparent);
  border: 1px solid color-mix(in srgb, var(--accent-primary) 12%, transparent);
  padding: var(--space-2);
  flex-shrink: 0;
}

.audio-tracks {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.audio-row {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}

.audio-label {
  min-width: 5rem;
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
}

.audio-row audio {
  flex: 1;
  min-width: 0;
  max-width: 100%;
}

/* Narrow modal: stack art above tracks so neither gets squeezed. */
@media (max-width: 560px) {
  .audio-body {
    grid-template-columns: 1fr;
    justify-items: center;
  }
}
</style>
