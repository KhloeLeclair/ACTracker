<script setup lang="ts">
import { CATEGORY_LABELS, CATEGORY_STATUSES, STATUS_LABELS } from "@shared/constants";
import { itemImageUrl } from "@shared/item-image";
import type { CollectionEntry, CollectionStatus, GameItem, ItemCategory } from "@shared/types";
import { Check, Circle, ExternalLink, Heart, MapPin, Users } from "lucide-vue-next";
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Modal } from "@/components/ui/modal";
import ItemImage from "./ItemImage.vue";
import { useItemName } from "@/composables/useItemName";
import { collections as collectionsApi } from "@/lib/api";
import { useCollectionStore } from "@/stores/collection";
import { useItemStore } from "@/stores/items";
import { useVillageStore } from "@/stores/village";
import { useVillageCacheStore } from "@/stores/villageCache";
import { tabsForCategory } from "./detailTabs";

const props = defineProps<{
	item: GameItem | null;
	open: boolean;
	contextVillageId?: string; // village being viewed — shown first in the modal
}>();

const emit = defineEmits<{
	close: [];
}>();

const villageStore = useVillageStore();
const collectionStore = useCollectionStore();
const villageCache = useVillageCacheStore();
const itemStore = useItemStore();
const route = useRoute();
const router = useRouter();
const { formatName } = useItemName();

const DEFAULT_TAB_ID = "villages";

import { itemStatusCache, itemStatusKey } from "./itemStatusCache";

const category = computed(() => props.item?.category as ItemCategory | undefined);
const data = computed(() => (props.item?.data ?? {}) as Record<string, unknown>);
const statuses = computed(() => (category.value ? CATEGORY_STATUSES[category.value] : []));

// ── Per-village collection state (single combined fetch) ──

const allVillageEntries = ref<Map<string, CollectionEntry>>(new Map());
const loadingEntries = ref(false);

interface FriendGroup {
	friendId: string;
	friendName: string;
	friendImage: string | null;
	villages: Array<{
		villageId: string;
		villageName: string;
		status: CollectionStatus | null;
		wishlisted: boolean;
	}>;
}

const friendGroups = ref<FriendGroup[]>([]);

// Exclude the primary village (the one shown at the top) from friend groups
// so we don't show it twice when viewing a friend's village directly.
const visibleFriendGroups = computed<FriendGroup[]>(() => {
	const primary = primaryVillageId.value;
	if (!primary) return friendGroups.value;
	return friendGroups.value
		.map((g) => ({
			...g,
			villages: g.villages.filter((v) => v.villageId !== primary),
		}))
		.filter((g) => g.villages.length > 0);
});
const loadingFriends = ref(false);

// Single fetch: user's villages + friend villages in one API call. Uses the
// session cache for instant re-open with a background refresh (SWR) so the
// modal never blocks on a round-trip when the user reopens it.
function applyStatusResult(
	result: Awaited<ReturnType<typeof collectionsApi.itemStatus>>,
	cat: ItemCategory,
	itemId: string,
) {
	const entries = new Map<string, CollectionEntry>();
	for (const v of result.myVillages) {
		if (v.status || v.wishlisted) {
			entries.set(v.villageId, {
				id: "",
				villageId: v.villageId,
				category: cat,
				itemId,
				status: v.status,
				wishlisted: v.wishlisted,
				tier: v.tier,
				metadata: v.metadata,
			} as CollectionEntry);
		}
	}
	for (const fv of result.friendVillages) {
		if (fv.status || fv.wishlisted) {
			entries.set(fv.villageId, {
				id: "",
				villageId: fv.villageId,
				category: cat,
				itemId,
				status: fv.status,
				wishlisted: fv.wishlisted,
				tier: null,
				metadata: null,
			} as CollectionEntry);
		}
	}
	allVillageEntries.value = entries;

	const groupMap = new Map<string, FriendGroup>();
	for (const fv of result.friendVillages) {
		if (!groupMap.has(fv.friendId)) {
			groupMap.set(fv.friendId, {
				friendId: fv.friendId,
				friendName: fv.friendName,
				friendImage: fv.friendImage,
				villages: [],
			});
		}
		groupMap.get(fv.friendId)!.villages.push({
			villageId: fv.villageId,
			villageName: fv.villageName,
			status: fv.status as CollectionStatus | null,
			wishlisted: fv.wishlisted,
		});
	}
	friendGroups.value = [...groupMap.values()];
}

watch(
	[() => props.open, () => props.item?.id],
	async ([open, itemId]) => {
		if (!open || !itemId || !category.value) {
			allVillageEntries.value = new Map();
			friendGroups.value = [];
			return;
		}

		const cat = category.value;
		// Prime the sibling list so the variations tab can detect spread
		// families on deep links (where only the single item was fetched).
		void itemStore.fetchCategory(cat).catch(() => {});
		const key = itemStatusKey(cat, itemId);
		const cached = itemStatusCache.get(key);
		if (cached) {
			applyStatusResult(cached, cat, itemId);
			loadingEntries.value = false;
			loadingFriends.value = false;
		} else {
			loadingEntries.value = true;
			loadingFriends.value = true;
		}

		try {
			const result = await collectionsApi.itemStatus(cat, itemId);
			itemStatusCache.set(key, result);
			if (props.open && props.item?.id === itemId) {
				applyStatusResult(result, cat, itemId);
			}
		} catch {
			if (!cached) {
				allVillageEntries.value = new Map();
				friendGroups.value = [];
			}
		} finally {
			loadingEntries.value = false;
			loadingFriends.value = false;
		}
	},
	{ immediate: true },
);

function getVillageEntry(villageId: string): CollectionEntry | undefined {
	return allVillageEntries.value.get(villageId);
}

function getVillageStatus(villageId: string): CollectionStatus | undefined {
	const entry = getVillageEntry(villageId);
	return (entry?.status as CollectionStatus | undefined) ?? undefined;
}

function isVillageWishlisted(villageId: string): boolean {
	return getVillageEntry(villageId)?.wishlisted ?? false;
}

// ── Status management per village ──

async function setStatusForVillage(villageId: string, status: CollectionStatus) {
	if (!props.item || !category.value) return;

	const current = getVillageStatus(villageId);
	const wishlisted = isVillageWishlisted(villageId);

	if (current === status) {
		// Clear status
		if (wishlisted) {
			const updated = await collectionsApi.set(villageId, {
				category: category.value,
				itemId: props.item.id,
				status: null as any,
				wishlisted: true,
			});
			allVillageEntries.value.set(villageId, updated);
		} else {
			await collectionsApi.remove(villageId, category.value, props.item.id);
			allVillageEntries.value.delete(villageId);
		}
	} else {
		const entry = await collectionsApi.set(villageId, {
			category: category.value,
			itemId: props.item.id,
			status,
			wishlisted,
		});
		allVillageEntries.value.set(villageId, entry);
	}

	// Mirror the change into the shared collection store so other pages react.
	const entry = allVillageEntries.value.get(villageId);
	if (entry) {
		collectionStore.upsertEntry(entry);
	} else {
		collectionStore.removeEntry(villageId, category.value, props.item.id);
	}

	// Trigger reactivity
	allVillageEntries.value = new Map(allVillageEntries.value);
}

async function toggleWishlistForVillage(villageId: string) {
	if (!props.item || !category.value) return;

	const entry = getVillageEntry(villageId);
	const newWishlisted = !isVillageWishlisted(villageId);

	if (entry) {
		if (!newWishlisted && !entry.status) {
			await collectionsApi.remove(villageId, category.value, props.item.id);
			allVillageEntries.value.delete(villageId);
		} else {
			const updated = await collectionsApi.set(villageId, {
				category: category.value,
				itemId: props.item.id,
				status: entry.status as any,
				wishlisted: newWishlisted,
			});
			allVillageEntries.value.set(villageId, updated);
		}
	} else {
		const created = await collectionsApi.set(villageId, {
			category: category.value,
			itemId: props.item.id,
			status: null as any,
			wishlisted: true,
		});
		allVillageEntries.value.set(villageId, created);
	}

	// Mirror into the shared collection store
	const updatedEntry = allVillageEntries.value.get(villageId);
	if (updatedEntry) {
		collectionStore.upsertEntry(updatedEntry);
	} else {
		collectionStore.removeEntry(villageId, category.value, props.item.id);
	}

	allVillageEntries.value = new Map(allVillageEntries.value);
}

// Primary village = context village if set, otherwise active village
const primaryVillageId = computed(
	() => props.contextVillageId ?? villageStore.villages[0]?.id ?? null,
);
const primaryDisplayName = computed(() => {
	if (!primaryVillageId.value) return null;
	return villageCache.getName(primaryVillageId.value);
});

// Ensure the village info is resolved when the modal opens
watch(
	[() => props.open, primaryVillageId],
	([open, vId]) => {
		if (open && vId) villageCache.resolve(vId);
	},
	{ immediate: true },
);

const primaryVillageStatus = computed(() => {
	if (!primaryVillageId.value) return undefined;
	return getVillageStatus(primaryVillageId.value);
});
const primaryVillageWishlisted = computed(() => {
	if (!primaryVillageId.value) return false;
	return isVillageWishlisted(primaryVillageId.value);
});
const primaryIsOwned = computed(() => {
	if (!primaryVillageId.value) return false;
	return villageStore.villages.some((v) => v.id === primaryVillageId.value);
});

// Other villages = all user villages except the primary one
const otherVillages = computed(() =>
	villageStore.villages.filter((v) => v.id !== primaryVillageId.value),
);

// Header flavor text — art items show the artist and real title inline beside
// the name. Kept in the shell since it's a simple label; per-category header
// slots can override if a category wants a richer treatment.
const artist = computed(() => (data.value.artist as string | null) ?? null);
const realTitle = computed(() => (data.value.real_title as string | null) ?? null);
const variationName = computed(() =>
	category.value === "clothing" ? ((data.value.variation_name as string | null) ?? null) : null,
);

// External wiki reference, if the import left us one. Rendered in the
// header for every category that carries a `wiki_url` field so users have
// a consistent place to jump out to Nookipedia for more detail.
const wikiUrl = computed(() => (data.value.wiki_url as string | null) ?? null);

// Speech-bubble name treatment for NPCs. Nookipedia carries two paired
// colors per NPC: `bubble_color` is the background of the in-game text
// window, `name_color` the character of the glyphs. Applying just one of
// them to text is unreadable (the light "paper" name_color on a light
// page, or a saturated bubble_color clashing with theme). Only when we
// have BOTH do we render the name inside a themed pill — otherwise fall
// back to the default h2 so readability always wins.
const nameColors = computed(() => {
	const bg = data.value.bubble_color as string | null | undefined;
	const fg = data.value.name_color as string | null | undefined;
	if (!bg || !fg) return null;
	return { background: bg, color: fg };
});

// Tabs: one for the shared "Villages" state, plus per-category detail tabs
// from the registry. Active tab state lives in the URL's `?tab=<id>` query
// param — drop for the default (`villages`) to keep URLs tidy, validate
// against the current category's tab list so an invalid deep link (e.g.
// `?tab=house` on a non-villager) falls back to the default.
const detailTabs = computed(() => {
	if (!category.value || !props.item) return [];
	const tabs = tabsForCategory(category.value);
	const siblings = itemStore.itemsByCategory.get(category.value) ?? [];
	const ctx = { siblings };
	return tabs.filter((t) => !t.shouldShow || t.shouldShow(props.item!, ctx));
});

const validTabIds = computed(() => {
	const ids = new Set<string>([DEFAULT_TAB_ID]);
	for (const t of detailTabs.value) ids.add(t.id);
	return ids;
});

const activeTab = computed<string>(() => {
	const q = route.query.tab;
	const candidate = typeof q === "string" ? q : DEFAULT_TAB_ID;
	return validTabIds.value.has(candidate) ? candidate : DEFAULT_TAB_ID;
});

function setActiveTab(id: string) {
	const q = { ...route.query };
	if (id === DEFAULT_TAB_ID) delete q.tab;
	else q.tab = id;
	router.replace({ query: q });
}
</script>

<template>
  <Modal :open="open" @close="emit('close')">
    <template v-if="item && wikiUrl" #actions>
      <a
        :href="wikiUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="item-wiki-link"
        :title="`View ${item.name} on Nookipedia`"
      >
        <ExternalLink :size="14" />
        <span>Nookipedia</span>
      </a>
    </template>
    <div v-if="item" class="item-detail">
      <!-- Header: image + title row with inline category badge. Exposed as a
           slot so a category can supply its own header (e.g. villager name
           badge themed with bubble_color) without replacing the shell. -->
      <slot name="header" :item="item">
        <div class="item-header">
          <ItemImage
            v-if="itemImageUrl(item)"
            :item="item"
            :alt="item.name"
            img-class="item-image"
          />
          <div class="item-header-text flex-min">
            <div class="item-title-row">
              <h2 v-if="nameColors" class="item-name-pill" :style="nameColors">
                {{ formatName(item.name) }}
              </h2>
              <h2 v-else>{{ formatName(item.name) }}</h2>
              <span class="item-category-badge">{{ CATEGORY_LABELS[category!] }}</span>
            </div>
            <span v-if="artist" class="item-artist">{{ realTitle ? `${realTitle} · ${artist}` : artist }}</span>
            <span v-if="variationName" class="item-variation">{{ variationName }}</span>
          </div>
        </div>
      </slot>

      <!-- Tabs: Villages is always present + whatever the category registry
           supplies for detail panels. -->
      <div class="item-tabs" role="tablist">
        <button
          type="button"
          class="item-tab"
          :class="{ active: activeTab === 'villages' }"
          role="tab"
          :aria-selected="activeTab === 'villages'"
          @click="setActiveTab('villages')"
        >
          Villages
        </button>
        <button
          v-for="tab in detailTabs"
          :key="tab.id"
          type="button"
          class="item-tab"
          :class="{ active: activeTab === tab.id }"
          role="tab"
          :aria-selected="activeTab === tab.id"
          @click="setActiveTab(tab.id)"
        >
          {{ tab.label }}
        </button>
      </div>

      <!-- Villages tab: all collection state -->
      <div v-show="activeTab === 'villages'" class="item-tab-panel" role="tabpanel">

      <!-- Primary village status (prominent) -->
      <div v-if="primaryVillageId && statuses.length > 0" class="item-status-section">
        <h3>
          <MapPin :size="12" />
          {{ primaryDisplayName }}
        </h3>
        <div v-if="primaryIsOwned" class="status-buttons">
          <button
            v-for="status in statuses"
            :key="status"
            class="status-btn"
            :class="{ active: primaryVillageStatus === status }"
            @click="setStatusForVillage(primaryVillageId!, status)"
          >
            <Check v-if="primaryVillageStatus === status" :size="14" />
            <Circle v-else :size="14" />
            {{ STATUS_LABELS[status] }}
          </button>
          <button
            class="status-btn wishlist-btn"
            :class="{ active: primaryVillageWishlisted }"
            @click="toggleWishlistForVillage(primaryVillageId!)"
          >
            <Heart :size="14" />
            Wishlist
          </button>
        </div>
        <div v-else class="status-readonly">
          <span v-if="primaryVillageStatus" class="status-tag">{{ STATUS_LABELS[primaryVillageStatus] }}</span>
          <span v-else class="status-tag missing">Not collected</span>
          <span v-if="primaryVillageWishlisted" class="status-tag wishlisted-tag">
            <Heart :size="12" /> Wishlisted
          </span>
        </div>
      </div>

      <!-- Other villages (compact) -->
      <div v-if="otherVillages.length > 0 && statuses.length > 0" class="item-other-villages">
        <h3><MapPin :size="12" /> Other Villages</h3>
        <div
          v-for="village in otherVillages"
          :key="village.id"
          class="other-village-row"
        >
          <RouterLink :to="`/v/${village.id}`" class="other-village-name" @click="emit('close')">{{ village.name }}</RouterLink>
          <div class="status-buttons compact">
            <button
              v-for="status in statuses"
              :key="status"
              class="status-btn-sm"
              :class="{ active: getVillageStatus(village.id) === status }"
              @click="setStatusForVillage(village.id, status)"
            >
              <Check v-if="getVillageStatus(village.id) === status" :size="12" />
              <Circle v-else :size="12" />
              {{ STATUS_LABELS[status] }}
            </button>
            <button
              class="status-btn-sm wishlist-sm"
              :class="{ active: isVillageWishlisted(village.id) }"
              @click="toggleWishlistForVillage(village.id)"
            >
              <Heart :size="12" />
            </button>
          </div>
        </div>
      </div>

      <!-- Friend statuses -->
      <div v-if="visibleFriendGroups.length > 0" class="item-friends-section">
        <h3><Users :size="12" /> Friends</h3>
        <div v-for="group in visibleFriendGroups" :key="group.friendId" class="friend-group">
          <div class="friend-group-header">
            <img
              v-if="group.friendImage"
              :src="group.friendImage"
              :alt="group.friendName"
              class="friend-avatar"
            />
            <span class="friend-group-name">{{ group.friendName }}</span>
          </div>
          <div
            v-for="v in group.villages"
            :key="v.villageId"
            class="friend-village-row"
          >
            <RouterLink
              :to="`/v/${v.villageId}`"
              class="friend-village-link"
              @click="emit('close')"
            >
              {{ v.villageName }}
            </RouterLink>
            <span class="friend-status" :class="{ collected: v.status }">
              {{ v.status ? 'Has it' : 'Missing' }}
            </span>
          </div>
        </div>
      </div>
      <div v-else-if="loadingFriends" class="item-friends-section">
        <h3><Users :size="12" /> Friends</h3>
        <p class="loading-text">Loading...</p>
      </div>

      </div>
      <!-- Registry-driven detail tabs. Each category supplies its own list
           via detailTabs.ts; the default is a single GenericDetailsTab. -->
      <div
        v-for="tab in detailTabs"
        v-show="activeTab === tab.id"
        :key="tab.id"
        class="item-tab-panel"
        role="tabpanel"
      >
        <component :is="tab.component" :item="item" />
      </div>
    </div>
  </Modal>
</template>

<style scoped>
.item-detail {
  display: flex;
  flex-direction: column;
  gap: var(--space-7);
}

/* Tab bar below the header */
.item-tabs {
  display: flex;
  gap: var(--space-1);
  border-bottom: 1.5px solid color-mix(in srgb, var(--accent-primary) 15%, transparent);
}

.item-tab {
  background: none;
  border: none;
  padding: var(--space-3) var(--space-6);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  cursor: pointer;
  border-bottom: 2px solid transparent;
  margin-bottom: -1.5px; /* overlap the container border-bottom */
  transition: color 0.15s, border-color 0.15s;
}

.item-tab:hover {
  color: var(--accent-text);
}

.item-tab.active {
  color: var(--accent-primary);
  border-bottom-color: var(--accent-primary);
}

.item-tab-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-7);
}

.item-header {
  display: flex;
  align-items: center;
  gap: var(--space-6);
}

.item-image,
:deep(.item-image) {
  width: 4rem;
  height: 4rem;
  object-fit: contain;
  flex-shrink: 0;
}

/* Nookipedia escape hatch — rendered into Modal.vue's `actions` slot so it
 * sits alongside the close button in the top-right. Kept subtle so it reads
 * as supplemental, not primary. */
.item-wiki-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3);
  background: color-mix(in srgb, var(--accent-primary) 6%, transparent);
  border: 1px solid color-mix(in srgb, var(--accent-primary) 14%, transparent);
  border-radius: 999px;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-primary);
  text-decoration: none;
  transition: background 0.12s, border-color 0.12s;
}

.item-wiki-link:hover {
  background: color-mix(in srgb, var(--accent-primary) 14%, transparent);
  border-color: color-mix(in srgb, var(--accent-primary) 28%, transparent);
}


.item-title-row {
  display: flex;
  align-items: baseline;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.item-header-text h2 {
  font-size: var(--text-2xl);
  font-weight: var(--weight-heavy);
  margin: 0;
}

/* Speech-bubble-styled name for NPCs whose import carries a paired
 * name_color / bubble_color. Background + foreground are inline-styled
 * from the item's data so contrast is always the designer-intended pair;
 * we only add the shape, padding, and a soft shadow to echo the in-game
 * dialog bubble feel. */
.item-name-pill {
  padding: 0.1em 0.6em;
  border-radius: var(--radius-blob-xs);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  /* Sit flush with the baseline-aligned category badge next to it. */
  line-height: 1.15;
}

.item-category-badge {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  padding: 0.15rem var(--space-2);
  border-radius: var(--radius-sm);
}

.item-artist {
  display: block;
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  margin-top: var(--space-1);
  font-style: italic;
}

.item-variation {
  display: block;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  margin-top: var(--space-1);
}

/* Active village status */

.item-status-section h3,
.item-other-villages h3,
.item-friends-section h3 {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text-muted);
  margin: 0 0 var(--space-3);
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.status-readonly {
  display: flex;
  gap: var(--space-2);
}

.status-tag {
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-sm);
}

.status-tag.missing {
  color: var(--accent-text-muted);
  background: color-mix(in srgb, var(--accent-text-muted) 8%, transparent);
}

.wishlisted-tag {
  color: var(--color-rose-400);
  background: color-mix(in srgb, var(--color-rose-400) 10%, transparent);
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.wishlisted-tag :deep(svg) {
  fill: currentColor;
}

/* Other villages (compact) */

.other-village-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) 0;
  border-bottom: 1px solid color-mix(in srgb, var(--accent-text-muted) 12%, transparent);
}

.other-village-row:last-child {
  border-bottom: none;
}

.other-village-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
}

.status-btn-sm {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  border: 1.5px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  background: none;
  color: var(--accent-text-muted);
  font-family: var(--font-sans);
  font-size: var(--text-2xs);
  font-weight: var(--weight-normal);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.15s;
}

.status-btn-sm:hover {
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.status-btn-sm.active {
  background: var(--accent-primary);
  border-color: var(--accent-primary);
  color: white;
}

.wishlist-sm {
  border-color: color-mix(in srgb, var(--color-rose-400) 20%, transparent);
}

.wishlist-sm:hover {
  border-color: var(--color-rose-400);
  color: var(--color-rose-400);
}

.wishlist-sm.active {
  background: var(--color-rose-400);
  border-color: var(--color-rose-400);
  color: white;
}

.wishlist-sm.active :deep(svg) {
  fill: currentColor;
}

.status-buttons.compact {
  gap: var(--space-1);
}

.status-buttons {
  display: flex;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.status-btn {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  background: none;
  color: var(--accent-text-muted);
  font-family: var(--font-sans);
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  border-radius: var(--radius-blob-xs);
  cursor: pointer;
  transition: all 0.15s;
}

.status-btn:hover {
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.status-btn.active {
  background: var(--accent-primary);
  border-color: var(--accent-primary);
  color: white;
}

.wishlist-btn {
  border-color: color-mix(in srgb, var(--color-rose-400) 25%, transparent);
}

.wishlist-btn:hover {
  border-color: var(--color-rose-400);
  color: var(--color-rose-400);
}

.wishlist-btn.active {
  background: var(--color-rose-400);
  border-color: var(--color-rose-400);
  color: white;
}

.wishlist-btn.active :deep(svg) {
  fill: currentColor;
}

/* Friends section */

.friend-group {
  margin-bottom: var(--space-3);
}

.friend-group-header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-1);
}

.friend-group-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
}

.friend-avatar {
  width: 1.25rem;
  height: 1.25rem;
  border-radius: var(--radius-full);
}

.friend-village-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-2) 0 var(--space-2) 1.65rem;
  border-bottom: 1px solid color-mix(in srgb, var(--accent-text-muted) 12%, transparent);
}

.friend-village-row:last-child {
  border-bottom: none;
}

.friend-village-link {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  text-decoration: none;
}

.friend-village-link:hover {
  color: var(--accent-primary);
}

.other-village-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  text-decoration: none;
}

.other-village-name:hover {
  color: var(--accent-primary);
}

.friend-status {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  opacity: 0.5;
}

.friend-status.collected {
  color: var(--accent-primary);
  opacity: 1;
}

.loading-text {
  font-size: var(--text-sm);
  color: var(--accent-text-muted);
  margin: 0;
}

</style>
