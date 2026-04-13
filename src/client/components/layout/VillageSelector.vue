<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useVillageStore } from '@/stores/village'
import { ChevronDown, Plus } from 'lucide-vue-next'

const store = useVillageStore()

const open = ref(false)
const elRef = ref<HTMLElement | null>(null)

function toggle() {
  open.value = !open.value
}

function select(id: string) {
  store.setActiveVillage(id)
  open.value = false
}

function handleClickOutside(e: MouseEvent) {
  if (elRef.value && !elRef.value.contains(e.target as Node)) {
    open.value = false
  }
}

onMounted(() => document.addEventListener('click', handleClickOutside))
onUnmounted(() => document.removeEventListener('click', handleClickOutside))
</script>

<template>
  <div v-if="store.loaded" ref="elRef" class="village-selector">
    <button
      v-if="store.hasVillages"
      class="village-pill"
      @click="toggle"
    >
      <span class="village-pill-name">{{ store.activeVillage?.name ?? 'Select village' }}</span>
      <ChevronDown :size="14" class="village-chevron" :class="{ open }" />
    </button>
    <RouterLink v-else to="/villages" class="village-pill village-pill-create">
      <Plus :size="14" />
      <span>Create village</span>
    </RouterLink>

    <Transition name="dropdown">
      <div v-if="open && store.villages.length > 0" class="village-dropdown-shadow">
        <div class="village-dropdown">
          <button
            v-for="village in store.villages"
            :key="village.id"
            class="village-option"
            :class="{ active: village.id === store.activeVillageId }"
            @click="select(village.id)"
          >
            <span class="village-option-name">{{ village.name }}</span>
            <span class="village-option-info">{{ village.hemisphere === 'north' ? 'N' : 'S' }} hemisphere</span>
          </button>
          <RouterLink to="/villages" class="village-option village-option-manage" @click="open = false">
            Manage villages
          </RouterLink>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.village-selector {
  position: relative;
}

.village-pill {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  color: var(--accent-primary);
  border: none;
  font-family: var(--font-sans);
  font-weight: 700;
  font-size: 0.8rem;
  padding: 0.3rem 0.6rem;
  border-radius: 0.5rem 0.6rem 0.55rem 0.65rem / 0.6rem 0.5rem 0.65rem 0.55rem;
  cursor: pointer;
  transition: background 0.15s;
  text-decoration: none;
}

.village-pill:hover {
  background: color-mix(in srgb, var(--accent-primary) 18%, transparent);
}

.village-pill-create {
  gap: 0.25rem;
}

.village-chevron {
  transition: transform 0.2s ease;
}

.village-chevron.open {
  transform: rotate(180deg);
}

.village-dropdown-shadow {
  position: absolute;
  top: calc(100% + 0.4rem);
  right: 0;
  z-index: 50;
  filter: drop-shadow(0 8px 24px rgba(107, 79, 46, 0.15));
}

.village-dropdown {
  min-width: 12rem;
  background: var(--accent-surface);
  clip-path: url(#blob-modal);
  padding: 1rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.village-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 0.45rem 0.65rem;
  border: none;
  background: none;
  font-family: var(--font-sans);
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--accent-text);
  text-decoration: none;
  text-align: left;
  cursor: pointer;
  border-radius: var(--radius-sm);
  transition: background-color 0.15s, color 0.15s;
}

.village-option:hover {
  background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
  color: var(--accent-primary);
}

.village-option.active {
  background: color-mix(in srgb, var(--accent-primary) 15%, transparent);
  color: var(--accent-primary);
}

.village-option-name {
  flex: 1;
}

.village-option-info {
  font-size: 0.7rem;
  font-weight: 500;
  color: var(--accent-text-muted);
  margin-left: 0.75rem;
}

.village-option-manage {
  margin-top: 0.25rem;
  padding-top: 0.5rem;
  border-top: 1px solid color-mix(in srgb, var(--accent-primary) 12%, transparent);
  font-size: 0.8rem;
  color: var(--accent-text-muted);
}
</style>
