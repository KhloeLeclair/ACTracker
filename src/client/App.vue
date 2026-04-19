<script setup lang="ts">
import {
	type CategoryNode,
	getCollectionGroups,
	pathForNode,
} from "@/lib/collection-tree";
import { useLocalStorage } from "@vueuse/core";
import { ChevronDown, Home, MapPin, TrendingUp } from "lucide-vue-next";
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useRouter } from "vue-router";
import AchievementDetailModal from "@/components/collection/AchievementDetailModal.vue";
import ItemDetailModal from "@/components/collection/ItemDetailModal.vue";
import BlobDefs from "@/components/layout/BlobDefs.vue";
import GlobalSearch from "@/components/layout/GlobalSearch.vue";
import ThemeToggle from "@/components/layout/ThemeToggle.vue";
import { useLiveUpdates } from "@/composables/useLiveUpdates";
import { type SeasonPreference, useTheme } from "@/composables/useTheme";
import { profile as profileApi } from "@/lib/api";
import { getCachedSession, signOut } from "@/lib/auth";
import { useItemDetailStore } from "@/stores/itemDetail";
import { useItemStore } from "@/stores/items";
import { useVillageStore } from "@/stores/village";

const router = useRouter();

// Initialize theme (sets data-theme and season-* class on <html>)
const { seasonPreference, setSeason } = useTheme();

// Auth state
const session = ref<{ user: { name: string; image: string | null } } | null>(null);
const userSlug = ref<string | null>(null);
const loading = ref(true);
const villageStore = useVillageStore();
const itemStore = useItemStore();
const itemDetail = useItemDetailStore();

// Live updates — started after auth, stopped on sign-out
const liveUpdates = useLiveUpdates();

onMounted(async () => {
	try {
		const res = await getCachedSession();
		if (res.data) {
			// Session + profile + villages came in one round-trip via /api/me.
			// Seed the reactive stores directly — no separate fetches needed.
			session.value = { user: res.data.user };
			userSlug.value = res.data.profile.shareSlug;
			villageStore.hydrate(res.data.villages);

			// Warm the category summary once per session. The store derives
			// it from the static catalog manifest (one tiny JSON fetch),
			// served with HTTP caching so reloads are effectively free.
			itemStore.fetchCategorySummary().catch(() => {
				/* non-critical */
			});

			// Sync timezone if it drifted since last visit, so the server can
			// compute the 5AM game-date rollover in the user's local time.
			const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
			if (browserTz && browserTz !== res.data.profile.timezone) {
				profileApi.update({ timezone: browserTz }).catch(() => {
					/* non-critical */
				});
			}

			liveUpdates.start();
		} else {
			session.value = null;
		}
	} catch {
		session.value = null;
	} finally {
		loading.value = false;
	}
});

onUnmounted(() => liveUpdates.stop());

// Logo dropdown
const logoOpen = ref(false);
const logoRef = ref<HTMLElement | null>(null);
const megaRef = ref<HTMLElement | null>(null);
// Persisted preferred village for the mega dropdown; falls back to first village.
// Cleared if the saved village no longer exists so the fallback kicks in.
const selectedMegaVillage = useLocalStorage<string | null>("actracker-mega-village", null);
const megaVillageId = computed(() => {
	const saved = selectedMegaVillage.value;
	if (saved && villageStore.villages.some((v) => v.id === saved)) return saved;
	return villageStore.villages[0]?.id ?? null;
});

const megaVillageName = computed(() => {
	if (!megaVillageId.value) return null;
	return villageStore.villages.find((v) => v.id === megaVillageId.value)?.name ?? null;
});

/** Build a tree-structured link for the mega menu. Prefers the
 *  village-scoped route when a mega village is selected; falls back
 *  to the unscoped shortcut which redirects to `_first`. */
function collectionRouteForNode(node: CategoryNode) {
	const segs = pathForNode(node);
	const params: Record<string, string> = {
		top: segs[0] ?? "",
		mid: segs[1] ?? "",
		leaf: segs[2] ?? "",
	};
	if (megaVillageId.value) {
		return { name: "collection" as const, params: { ...params, villageId: megaVillageId.value } };
	}
	return { name: "collection-shortcut" as const, params };
}

const collectionGroups = computed(() => getCollectionGroups());

const turnipPath = computed(() =>
	megaVillageId.value ? `/v/${megaVillageId.value}/turnips` : null,
);

function toggleLogo() {
	logoOpen.value = !logoOpen.value;
}

function closeLogo() {
	logoOpen.value = false;
}

// User dropdown
const dropdownOpen = ref(false);
const dropdownRef = ref<HTMLElement | null>(null);

function toggleDropdown() {
	dropdownOpen.value = !dropdownOpen.value;
}

function closeDropdown() {
	dropdownOpen.value = false;
}

function handleClickOutside(e: MouseEvent) {
	// Use composedPath() rather than contains(e.target) — the path is captured
	// synchronously at event dispatch, so it still reflects the original DOM
	// even if Vue has since swapped the clicked element (e.g. ThemeToggle
	// replacing its icon after a click, which would otherwise make the handler
	// think the click happened "outside").
	const path = e.composedPath();
	if (dropdownRef.value && !path.includes(dropdownRef.value)) {
		closeDropdown();
	}
	// Mega dropdown stays open only if the click was on the logo button itself
	// or inside the mega panel. Clicks on other nav items (Dashboard, user menu)
	// should close it.
	const clickedLogo = logoRef.value && path.includes(logoRef.value);
	const clickedMega = megaRef.value && path.includes(megaRef.value);
	if (!clickedLogo && !clickedMega) {
		closeLogo();
	}
}

onMounted(() => document.addEventListener("click", handleClickOutside));
onUnmounted(() => document.removeEventListener("click", handleClickOutside));

async function handleSignOut() {
	closeDropdown();
	liveUpdates.stop();
	await signOut();
	session.value = null;
	window.location.href = "/";
}
</script>

<template>
  <div class="app">
    <BlobDefs />
    <header class="app-header">
      <nav class="app-nav">
        <button ref="logoRef" class="nav-logo" @click="toggleLogo">
          ACTracker
          <ChevronDown :size="14" class="logo-chevron" :class="{ open: logoOpen }" />
        </button>
        <GlobalSearch v-if="!loading && session?.user" class="nav-search" />
        <div class="nav-links">
          <template v-if="!loading">
            <template v-if="session?.user">
              <RouterLink to="/dashboard">Dashboard</RouterLink>
              <RouterLink to="/villages">Villages</RouterLink>
              <div ref="dropdownRef" class="nav-user-menu">
                <button class="nav-user-button" @click="toggleDropdown">
                  <img
                    v-if="session.user.image"
                    :src="session.user.image"
                    :alt="session.user.name"
                    class="nav-avatar"
                  />
                  <span>{{ session.user.name }}</span>
                  <ChevronDown :size="14" class="nav-chevron" :class="{ open: dropdownOpen }" />
                </button>
                <Transition name="dropdown">
                  <div v-if="dropdownOpen" class="nav-dropdown-shadow">
                    <div class="nav-dropdown">
                      <RouterLink v-if="userSlug" :to="`/u/${userSlug}`" class="dropdown-item" @click="closeDropdown">
                        Profile
                      </RouterLink>
                      <RouterLink to="/profile" class="dropdown-item" @click="closeDropdown">
                        Settings
                      </RouterLink>
                      <RouterLink to="/friends" class="dropdown-item" @click="closeDropdown">
                        Friends
                      </RouterLink>
                      <RouterLink to="/import" class="dropdown-item" @click="closeDropdown">
                        Import Save
                      </RouterLink>
                      <RouterLink to="/credits" class="dropdown-item" @click="closeDropdown">
                        Credits
                      </RouterLink>
                      <div class="dropdown-theme-row">
                        <span class="dropdown-item-label">Theme</span>
                        <ThemeToggle />
                      </div>
                      <div class="dropdown-theme-row">
                        <span class="dropdown-item-label">Season</span>
                        <select
                          :value="seasonPreference"
                          class="dropdown-season-select"
                          @change="setSeason(($event.target as HTMLSelectElement).value as SeasonPreference)"
                        >
                          <option value="auto">Auto</option>
                          <option value="spring">Spring</option>
                          <option value="summer">Summer</option>
                          <option value="autumn">Autumn</option>
                          <option value="winter">Winter</option>
                        </select>
                      </div>
                      <button class="dropdown-item dropdown-sign-out" @click="handleSignOut">
                        Sign out
                      </button>
                    </div>
                  </div>
                </Transition>
              </div>
            </template>
            <template v-else>
              <RouterLink to="/login">Sign in</RouterLink>
              <ThemeToggle />
            </template>
          </template>
        </div>
      </nav>
      <Transition name="mega">
        <div v-if="logoOpen" ref="megaRef" class="mega-dropdown">
          <div class="mega-dropdown-inner">
            <div class="mega-top-row">
              <div class="mega-top-links">
                <RouterLink to="/" class="mega-home-link" @click="closeLogo">
                  <Home :size="16" />
                  Home
                </RouterLink>
                <RouterLink
                  v-if="turnipPath"
                  :to="turnipPath"
                  class="mega-home-link"
                  @click="closeLogo"
                >
                  <TrendingUp :size="16" />
                  Turnips
                </RouterLink>
              </div>
              <div v-if="villageStore.villages.length > 0" class="mega-village-picker">
                <MapPin :size="12" />
                <button
                  v-for="village in villageStore.villages"
                  :key="village.id"
                  class="mega-village-btn"
                  :class="{ active: megaVillageId === village.id }"
                  @click="selectedMegaVillage = village.id"
                >
                  {{ village.name }}
                </button>
              </div>
            </div>
            <div class="mega-columns">
              <div v-for="group in collectionGroups" :key="group.node.id" class="mega-column">
                <RouterLink
                  :to="collectionRouteForNode(group.node)"
                  class="mega-group-label"
                  @click="closeLogo"
                >
                  {{ group.node.label }}
                </RouterLink>
                <RouterLink
                  v-for="child in group.children"
                  :key="child.node.id"
                  :to="collectionRouteForNode(child.node)"
                  class="mega-item"
                  @click="closeLogo"
                >
                  {{ child.node.label }}
                </RouterLink>
              </div>
            </div>
          </div>
        </div>
      </Transition>
    </header>
    <main class="app-main">
      <RouterView />
    </main>

    <!-- Globally-mounted detail modals. Opened via useItemDetailStore from
         anywhere in the app (header search, dashboard cards, etc). -->
    <AchievementDetailModal
      v-if="itemDetail.isAchievement"
      :item="itemDetail.item"
      :open="itemDetail.isOpen"
      :context-village-id="itemDetail.contextVillageId ?? undefined"
      @close="itemDetail.close()"
    />
    <ItemDetailModal
      v-else
      :item="itemDetail.item"
      :open="itemDetail.isOpen"
      :context-village-id="itemDetail.contextVillageId ?? undefined"
      @close="itemDetail.close()"
    />
  </div>
</template>

<style>
/* Logo + mega dropdown */

.nav-logo {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  font-size: 1.5rem;
  font-weight: var(--weight-bold);
  color: var(--accent-primary);
  letter-spacing: -0.025em;
  background: none;
  border: none;
  cursor: pointer;
  font-family: var(--font-sans);
  padding: 0;
}

.nav-logo:hover {
  opacity: 0.85;
}

.logo-chevron {
  transition: transform 0.2s ease;
}

.logo-chevron.open {
  transform: rotate(180deg);
}

.mega-dropdown {
  position: absolute;
  left: 0;
  right: 0;
  z-index: 50;
  background: var(--accent-surface);
  border-top: 1px solid color-mix(in srgb, var(--accent-primary) 12%, transparent);
  border-bottom: 2px solid var(--accent-primary);
  box-shadow: var(--shadow-lg);
}

.mega-dropdown-inner {
  max-width: 72rem;
  margin: 0 auto;
  padding: var(--space-7) var(--space-8);
}

.mega-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--space-5);
  padding-bottom: var(--space-4);
  border-bottom: 1px solid color-mix(in srgb, var(--accent-primary) 12%, transparent);
}

.mega-top-links {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.mega-home-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-base);
  font-weight: var(--weight-medium);
  color: var(--accent-text);
  text-decoration: none;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  transition: background 0.15s, color 0.15s;
}

.mega-home-link:hover {
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
  color: var(--accent-primary);
}

.mega-village-picker {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--accent-text-muted);
}

.mega-village-btn {
  background: none;
  border: 1.5px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  color: var(--accent-text-muted);
  font-family: var(--font-sans);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-blob-xs);
  cursor: pointer;
  transition: all 0.15s;
}

.mega-village-btn:hover {
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.mega-village-btn.active {
  background: var(--accent-primary);
  border-color: var(--accent-primary);
  color: white;
}

.mega-columns {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: var(--space-8);
}

.mega-column {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.mega-group-label {
  font-size: var(--text-2xs);
  font-weight: var(--weight-bold);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--accent-primary);
  padding: 0 var(--space-3) var(--space-2);
}

.mega-item {
  display: block;
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  font-weight: var(--weight-normal);
  color: var(--accent-text);
  text-decoration: none;
  transition: background 0.15s, color 0.15s;
}

.mega-item:hover {
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
  color: var(--accent-primary);
}

/* Mega dropdown transition — slide down, no scale */
.mega-enter-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.mega-leave-active {
  transition: opacity 0.12s ease, transform 0.12s ease;
}
.mega-enter-from {
  opacity: 0;
  transform: translateY(-0.5rem);
}
.mega-leave-to {
  opacity: 0;
  transform: translateY(-0.25rem);
}

/* User dropdown */

.nav-user-menu {
  position: relative;
}

.nav-user-button {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  background: none;
  border: none;
  color: var(--accent-text-muted);
  font-weight: var(--weight-normal);
  font-size: var(--text-md);
  cursor: pointer;
  font-family: var(--font-sans);
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-md);
  transition: color 0.15s, background-color 0.15s;
}

.nav-user-button:hover {
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
}

.nav-avatar {
  width: 1.5rem;
  height: 1.5rem;
  border-radius: var(--radius-full);
}

.nav-chevron {
  transition: transform 0.2s ease;
}

.nav-chevron.open {
  transform: rotate(180deg);
}

.nav-dropdown-shadow {
  position: absolute;
  top: calc(100% + 0.4rem);
  right: 0;
  z-index: 50;
  filter: drop-shadow(0 8px 24px rgba(107, 79, 46, 0.15));
}

.nav-dropdown {
  min-width: 13rem;
  background: var(--accent-surface);
  clip-path: url(#blob-modal);
  padding: var(--space-6) var(--space-5);
  display: flex;
  flex-direction: column;
}

.dropdown-item {
  display: block;
  width: 100%;
  padding: var(--space-3) var(--space-5);
  border: none;
  background: none;
  color: var(--accent-text);
  font-weight: var(--weight-normal);
  font-size: var(--text-base);
  font-family: var(--font-sans);
  text-decoration: none;
  text-align: left;
  cursor: pointer;
  border-radius: var(--radius-sm);
  transition: background-color 0.15s, color 0.15s;
}

.dropdown-item:hover {
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
  color: var(--accent-primary);
}

.dropdown-theme-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-6);
  padding: var(--space-1) var(--space-5);
}

.dropdown-season-select {
  background: var(--accent-bg);
  border: 1.5px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  border-radius: var(--radius-sm);
  color: var(--accent-text);
  font-family: var(--font-sans);
  font-weight: var(--weight-normal);
  font-size: var(--text-xs);
  padding: var(--space-1) var(--space-2);
  cursor: pointer;
  outline: none;
  transition: border-color 0.15s;
}

.dropdown-season-select:hover,
.dropdown-season-select:focus {
  border-color: var(--accent-primary);
}

.dropdown-item-label {
  font-size: var(--text-base);
  font-weight: var(--weight-normal);
  color: var(--accent-text);
}

.dropdown-sign-out:hover {
  background: color-mix(in srgb, var(--color-rose-500) 10%, transparent);
  color: var(--color-rose-500);
}

/* Dropdown transition */
.dropdown-enter-active {
  animation: ac-pop-in 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) both;
}
.dropdown-leave-active {
  transition: opacity 0.12s ease, transform 0.12s ease;
}
.dropdown-leave-to {
  opacity: 0;
  transform: scale(0.95);
}
</style>
