<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useVillageStore } from '@/stores/village'
import { collections as collectionsApi } from '@/lib/api'
import { useItemStore } from '@/stores/items'
import { useCollectionStore } from '@/stores/collection'
import { CATEGORY_GROUPS, CATEGORY_LABELS } from '@shared/constants'
import type { Village, ItemCategory, GameItem, Hemisphere, NativeFruit } from '@shared/types'
import { MapPin, TreePalm, Heart, Pencil, Trash2, AlertTriangle } from 'lucide-vue-next'
import ItemDetailModal from '@/components/collection/ItemDetailModal.vue'
import PatternFlag from '@/components/ui/PatternFlag.vue'
import { Modal } from '@/components/ui/modal'
import VillageForm from '@/components/forms/VillageForm.vue'
import WeatherDisplay from '@/components/village/WeatherDisplay.vue'
import TurnipCard from '@/components/turnips/TurnipCard.vue'
import { usePageTitle } from '@/composables/usePageTitle'
import { itemImageUrl } from '@shared/item-image'

const route = useRoute()
const router = useRouter()
const villageStore = useVillageStore()
const itemStore = useItemStore()
const collectionStore = useCollectionStore()

const villageId = computed(() => route.params.villageId as string)

// Village info
const village = ref<Village | null>(null)
const loading = ref(true)

usePageTitle(() => village.value?.name ?? null)

// Resolved item data for villagers and wishlisted items
const villagerItems = ref<GameItem[]>([])
const wishlistItems = ref<GameItem[]>([])

const isOwner = computed(() => {
  if (!village.value || !villageStore.villages.length) return false
  return villageStore.villages.some(v => v.id === village.value!.id)
})

// Edit modal
const editModalOpen = ref(false)
const editBusy = ref(false)

const editInitialName = computed(() => village.value?.name ?? '')
const editInitialHemisphere = computed<Hemisphere>(() => village.value?.hemisphere ?? 'north')
const editInitialFruit = computed<NativeFruit | ''>(() => (village.value?.nativeFruit ?? '') as NativeFruit | '')
const editInitialWeatherSeed = computed(() => village.value?.weatherSeed?.toString() ?? '')
const editExistingNames = computed(() =>
  villageStore.villages.filter(v => v.id !== village.value?.id).map(v => v.name)
)

function openEdit() {
  if (!village.value) return
  editModalOpen.value = true
}

async function saveEdit(payload: { name: string; hemisphere: Hemisphere; nativeFruit: NativeFruit | ''; weatherSeed: string }) {
  if (!village.value) return
  editBusy.value = true
  try {
    const seed = payload.weatherSeed ? parseInt(payload.weatherSeed, 10) : undefined
    const parsedSeed = seed && !isNaN(seed) ? seed : undefined
    await villageStore.updateVillage(village.value.id, {
      name: payload.name,
      hemisphere: payload.hemisphere,
      nativeFruit: payload.nativeFruit || undefined,
      weatherSeed: parsedSeed ?? null,
    })
    village.value = { ...village.value, name: payload.name, hemisphere: payload.hemisphere, nativeFruit: payload.nativeFruit || null, weatherSeed: parsedSeed ?? null }
    editModalOpen.value = false
  } finally {
    editBusy.value = false
  }
}

// Delete confirm modal
const deleteModalOpen = ref(false)
const deleteReady = ref(false)
const deleting = ref(false)
let deleteTimer: ReturnType<typeof setTimeout> | null = null

function openDeleteConfirm() {
  deleteReady.value = false
  deleteModalOpen.value = true
  if (deleteTimer) clearTimeout(deleteTimer)
  deleteTimer = setTimeout(() => { deleteReady.value = true }, 1000)
}

function closeDeleteConfirm() {
  deleteModalOpen.value = false
  deleteReady.value = false
  if (deleteTimer) { clearTimeout(deleteTimer); deleteTimer = null }
}

async function confirmDelete() {
  if (!village.value || !deleteReady.value) return
  deleting.value = true
  try {
    await villageStore.deleteVillage(village.value.id)
    deleteModalOpen.value = false
    router.push('/villages')
  } finally {
    deleting.value = false
  }
}

const accessDenied = ref(false)

async function fetchData() {
  loading.value = true
  accessDenied.value = false
  try {
    const [villageInfo] = await Promise.all([
      collectionsApi.villageInfo(villageId.value),
      collectionStore.fetchForVillage(villageId.value, true),
      itemStore.fetchCategorySummary(),
    ])
    village.value = villageInfo
    const villageEntries = collectionStore.getEntries(villageId.value)

    // Resolve current villagers
    const currentVillagerEntries = villageEntries.filter(
      e => e.category === 'villager' && e.status === 'current'
    )
    if (currentVillagerEntries.length > 0) {
      const resolved = await itemStore.fetchItemsByIds(currentVillagerEntries.map(e => e.itemId))
      villagerItems.value = resolved.sort((a, b) => a.name.localeCompare(b.name))
    } else {
      villagerItems.value = []
    }

    // Resolve wishlisted items
    const wishlistEntries = villageEntries.filter(e => e.wishlisted)
    if (wishlistEntries.length > 0) {
      const resolved = await itemStore.fetchItemsByIds(wishlistEntries.map(e => e.itemId))
      wishlistItems.value = resolved.sort((a, b) => a.name.localeCompare(b.name))
    } else {
      wishlistItems.value = []
    }
  } catch (err: any) {
    if (err?.status === 403) {
      accessDenied.value = true
    } else {
      village.value = null
    }
  } finally {
    loading.value = false
  }
}

watch(villageId, () => fetchData(), { immediate: true })

// Progress helpers — sourced from the shared store so live updates flow in
function collectedCount(category: ItemCategory): number {
  return collectionStore.collectedCount(villageId.value, category)
}

function totalCount(category: ItemCategory): number {
  return itemStore.getCategoryCount(category)
}

function groupProgress(categories: ItemCategory[]): { collected: number; total: number } {
  let collected = 0
  let total = 0
  for (const cat of categories) {
    collected += collectedCount(cat)
    total += totalCount(cat)
  }
  return { collected, total }
}

function percentage(collected: number, total: number): number {
  if (total === 0) return 0
  return Math.round((collected / total) * 100)
}

// Detail modal
const selectedItem = ref<GameItem | null>(null)
const modalOpen = ref(false)

function openDetail(item: GameItem) {
  selectedItem.value = item
  modalOpen.value = true
}
</script>

<template>
  <div class="village-profile">
    <div v-if="loading" class="placeholder">Loading...</div>

    <div v-else-if="accessDenied" class="placeholder">
      <h2>Collection is private</h2>
      <p>This user's collection is not publicly visible.</p>
    </div>

    <div v-else-if="!village" class="placeholder">Village not found.</div>

    <template v-else>
      <!-- Village header -->
      <div class="village-hero-shadow">
        <div class="village-hero">
          <PatternFlag
            v-if="village.flagPattern"
            :pattern="village.flagPattern"
            :size="5"
          />
          <div class="village-hero-info">
            <div class="village-hero-title-row">
              <h1>{{ village.name }}</h1>
              <RouterLink
                v-if="(village as any).ownerSlug && !isOwner"
                :to="`/u/${(village as any).ownerSlug}`"
                class="village-owner-link"
              >
                <img
                  v-if="(village as any).ownerAvatar"
                  :src="(village as any).ownerAvatar"
                  class="owner-avatar"
                />
                {{ (village as any).ownerName ?? (village as any).ownerSlug }}
              </RouterLink>
              <span v-else-if="isOwner" class="village-hero-badge">Your island</span>
            </div>
            <div class="village-hero-details">
              <span><MapPin :size="14" /> {{ village.hemisphere === 'north' ? 'Northern' : 'Southern' }} hemisphere</span>
              <span v-if="village.nativeFruit"><TreePalm :size="14" /> {{ village.nativeFruit }}</span>
            </div>
          </div>
          <div v-if="isOwner" class="village-hero-actions">
            <button class="btn-action" @click="openEdit" title="Edit village">
              <Pencil :size="14" />
            </button>
            <button class="btn-action btn-delete" @click="openDeleteConfirm" title="Delete village">
              <Trash2 :size="14" />
            </button>
          </div>
        </div>
      </div>

      <!-- Edit modal -->
      <Modal :open="editModalOpen" @close="editModalOpen = false">
        <h2 class="modal-title">Edit village</h2>
        <VillageForm
          :initial-name="editInitialName"
          :initial-hemisphere="editInitialHemisphere"
          :initial-fruit="editInitialFruit"
          :initial-weather-seed="editInitialWeatherSeed"
          submit-label="Save"
          :existing-names="editExistingNames"
          :loading="editBusy"
          @submit="saveEdit"
          @cancel="editModalOpen = false"
        />
      </Modal>

      <!-- Delete confirm modal -->
      <Modal :open="deleteModalOpen" @close="closeDeleteConfirm">
        <div class="delete-confirm">
          <AlertTriangle :size="32" class="delete-icon" />
          <h2 class="modal-title">Delete {{ village.name }}?</h2>
          <p class="delete-warning">
            This will permanently delete this village and all its collection data, checklists, and progress. This action cannot be undone.
          </p>
          <div class="form-actions delete-actions">
            <button
              class="btn-danger"
              :disabled="!deleteReady || deleting"
              @click="confirmDelete"
            >
              <Trash2 :size="14" />
              {{ deleteReady ? 'Delete village' : 'Wait...' }}
            </button>
            <button type="button" class="btn-cancel" @click="closeDeleteConfirm">
              Cancel
            </button>
          </div>
        </div>
      </Modal>

      <!-- Weather (only if village has a weather seed set) -->
      <WeatherDisplay :village="village" />

      <!-- Turnips (only if recorded for the current week) -->
      <div class="turnip-section">
        <TurnipCard :village="village" :show-village-name="false" />
      </div>

      <!-- Current villagers -->
      <section v-if="villagerItems.length > 0" class="villagers-section">
        <h2>Current Residents</h2>
        <div class="villager-grid">
          <div
            v-for="v in villagerItems"
            :key="v.id"
            class="villager-card"
            @click="openDetail(v)"
          >
            <img
              v-if="itemImageUrl(v)"
              :src="itemImageUrl(v)!"
              :alt="v.name"
              class="villager-avatar"
              loading="lazy"
            />
            <div class="villager-info">
              <span class="villager-name">{{ v.name }}</span>
              <span class="villager-species">{{ (v.data as any)?.species }} · {{ (v.data as any)?.personality }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- Wishlist -->
      <section v-if="wishlistItems.length > 0" class="wishlist-section">
        <h2><Heart :size="16" /> Wishlist</h2>
        <div class="wishlist-grid">
          <div
            v-for="item in wishlistItems"
            :key="item.id"
            class="wishlist-item"
            @click="openDetail(item)"
          >
            <img
              v-if="itemImageUrl(item)"
              :src="itemImageUrl(item)!"
              :alt="item.name"
              class="wishlist-item-icon"
              loading="lazy"
            />
            <div class="wishlist-item-text">
              <span class="wishlist-item-name">{{ item.name }}</span>
              <span class="wishlist-item-category">{{ CATEGORY_LABELS[item.category as ItemCategory] }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- Collection progress -->
      <section class="progress-sections">
        <div v-for="group in CATEGORY_GROUPS" :key="group.label" class="progress-group">
          <div class="group-header">
            <h2>{{ group.label }}</h2>
            <span class="group-summary">
              {{ groupProgress(group.categories).collected }}
              / {{ groupProgress(group.categories).total }}
            </span>
          </div>

          <div class="group-progress-bar">
            <div
              class="group-progress-fill"
              :style="{
                width: percentage(
                  groupProgress(group.categories).collected,
                  groupProgress(group.categories).total
                ) + '%'
              }"
            />
          </div>

          <div class="progress-cards">
            <RouterLink
              v-for="cat in group.categories"
              :key="cat"
              :to="`/v/${village.id}/collection/${cat}`"
              class="progress-card"
            >
              <span class="card-label">{{ CATEGORY_LABELS[cat] }}</span>
              <div class="progress-bar">
                <div
                  class="progress-fill"
                  :style="{ width: percentage(collectedCount(cat), totalCount(cat)) + '%' }"
                />
              </div>
              <span class="card-count">
                {{ collectedCount(cat) }} / {{ totalCount(cat) }}
              </span>
            </RouterLink>
          </div>
        </div>
      </section>

      <!-- Detail modal -->
      <ItemDetailModal
        :item="selectedItem"
        :open="modalOpen"
        :context-village-id="villageId"
        @close="modalOpen = false"
      />
    </template>
  </div>
</template>

<style scoped>
.village-profile {
  max-width: 72rem;
}

/* Village hero */

.village-hero-shadow {
  filter: drop-shadow(0 4px 12px rgba(107, 79, 46, 0.1));
  margin-bottom: 2rem;
}

.village-hero {
  background: var(--accent-surface);
  clip-path: url(#blob-panel);
  padding: 2rem 2rem;
  display: flex;
  align-items: center;
  gap: 1rem;
}

.village-hero-info {
  flex: 1;
}

.village-hero h1 {
  font-size: 2rem;
  font-weight: 900;
  margin: 0 0 0.35rem;
}

.village-hero-details {
  display: flex;
  gap: 1.25rem;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--accent-text-muted);
}

.village-hero-details span {
  display: flex;
  align-items: center;
  gap: 0.3rem;
}

.village-hero-title-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 0.35rem;
}

.village-hero-title-row h1 {
  margin: 0;
}

.owner-avatar {
  width: 1.25rem;
  height: 1.25rem;
  border-radius: var(--radius-full);
  object-fit: cover;
}

.village-owner-link {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--accent-text-muted);
  text-decoration: none;
  padding: 0.25rem 0.5rem;
  border-radius: var(--radius-sm);
  transition: background 0.15s, color 0.15s;
  flex-shrink: 0;
}

.village-owner-link:hover {
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
}

.village-hero-badge {
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  padding: 0.25rem 0.6rem;
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}

/* Owner actions */

.village-hero-actions {
  display: flex;
  gap: 0.35rem;
  align-items: center;
  flex-shrink: 0;
}

.btn-action {
  display: flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  color: var(--accent-text-muted);
  cursor: pointer;
  padding: 0.4rem;
  border-radius: var(--radius-sm);
  transition: color 0.15s, background 0.15s;
}

.btn-action:hover {
  color: var(--accent-primary);
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
}

.btn-delete:hover {
  color: var(--color-rose-500);
  background: color-mix(in srgb, var(--color-rose-500) 8%, transparent);
}

/* Modal forms */

.modal-title {
  font-size: 1.1rem;
  font-weight: 800;
  margin: 0 0 1rem;
}

/* Delete confirm */

.delete-confirm {
  text-align: center;
}

.delete-icon {
  color: var(--color-rose-500);
  margin-bottom: 0.5rem;
}

.delete-warning {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--accent-text-muted);
  line-height: 1.5;
  margin: 0.5rem 0 0;
}

.delete-actions {
  justify-content: center;
  margin-top: 1.25rem;
}

.btn-danger {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  border: none;
  font-family: var(--font-sans);
  font-weight: 700;
  font-size: 0.8rem;
  padding: 0.4rem 0.8rem;
  border-radius: var(--radius-md);
  cursor: pointer;
  background: var(--color-rose-500);
  color: white;
  transition: filter 0.15s, opacity 0.15s;
}

.btn-danger:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Current villagers */

.villagers-section {
  margin-bottom: 2rem;
}

.villagers-section h2 {
  font-size: 1.2rem;
  font-weight: 800;
  margin: 0 0 1rem;
}

.villager-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
  gap: 0.6rem;
}

.villager-card {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.5rem 0.7rem;
  background: var(--accent-surface);
  border-radius: 0.7rem 0.9rem 0.8rem 1rem / 0.9rem 0.7rem 1rem 0.8rem;
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
}

.villager-card:hover {
  background: color-mix(in srgb, var(--accent-primary) 6%, var(--accent-surface));
  transform: translateY(-1px);
}

.villager-avatar {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: var(--radius-full);
  object-fit: contain;
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
  flex-shrink: 0;
}

.villager-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.villager-name {
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--accent-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.villager-species {
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--accent-text-muted);
}

/* Turnip row wrapper — matches the bottom spacing of the other sections on
   this page. The shared TurnipCard doesn't bake in its own margin because on
   the dashboard the `.turnips-list` wrapper manages spacing with `gap`. */
.turnip-section {
  margin-bottom: 2rem;
}

/* Wishlist */

.wishlist-section {
  margin-bottom: 2rem;
}

.wishlist-section h2 {
  font-size: 1.2rem;
  font-weight: 800;
  margin: 0 0 1rem;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--color-rose-400);
}

.wishlist-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
  gap: 0.5rem;
}

.wishlist-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.4rem 0.6rem;
  background: var(--accent-surface);
  border-radius: 0.5rem 0.6rem 0.55rem 0.65rem / 0.6rem 0.5rem 0.65rem 0.55rem;
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
}

.wishlist-item:hover {
  background: color-mix(in srgb, var(--color-rose-400) 6%, var(--accent-surface));
  transform: translateY(-1px);
}

.wishlist-item-icon {
  width: 1.75rem;
  height: 1.75rem;
  object-fit: contain;
  flex-shrink: 0;
}

.wishlist-item-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.wishlist-item-name {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--accent-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wishlist-item-category {
  font-size: 0.65rem;
  font-weight: 600;
  color: var(--accent-text-muted);
}

/* Progress */

.progress-sections {
  display: flex;
  flex-direction: column;
  gap: 2rem;
}

.group-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 0.4rem;
}

.group-header h2 {
  font-size: 1rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-primary);
  margin: 0;
}

.group-summary {
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--accent-text-muted);
}

.group-progress-bar {
  height: 0.4rem;
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  border-radius: var(--radius-full);
  margin-bottom: 0.75rem;
  overflow: hidden;
}

.group-progress-fill {
  height: 100%;
  background: var(--accent-primary);
  border-radius: var(--radius-full);
  transition: width 0.5s ease;
}

.progress-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
  gap: 0.75rem;
}

.progress-card {
  display: block;
  background: var(--accent-surface);
  clip-path: url(#blob-panel);
  filter: drop-shadow(0 2px 6px rgba(107, 79, 46, 0.08));
  padding: 1rem;
  text-decoration: none;
  transition: transform 0.15s, filter 0.15s;
}

.progress-card:hover {
  transform: translateY(-2px);
  filter: drop-shadow(0 4px 12px rgba(107, 79, 46, 0.12));
}

.card-label {
  font-weight: 700;
  color: var(--accent-text);
  font-size: 0.9rem;
}

.progress-bar {
  height: 0.5rem;
  background: color-mix(in srgb, var(--accent-primary) 15%, transparent);
  border-radius: var(--radius-full);
  margin: 0.5rem 0 0.4rem;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: var(--accent-primary);
  border-radius: var(--radius-full);
  transition: width 0.3s ease;
}

.card-count {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--accent-text-muted);
}
</style>
