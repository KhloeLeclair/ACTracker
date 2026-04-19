<script setup lang="ts">
import { ChevronDown, Plus } from "lucide-vue-next";
import { onMounted, onUnmounted, ref } from "vue";
import { useVillageStore } from "@/stores/village";

const store = useVillageStore();

const open = ref(false);
const elRef = ref<HTMLElement | null>(null);

function toggle() {
	open.value = !open.value;
}

function select(id: string) {
	store.setActiveVillage(id);
	open.value = false;
}

function handleClickOutside(e: MouseEvent) {
	if (elRef.value && !elRef.value.contains(e.target as Node)) {
		open.value = false;
	}
}

onMounted(() => document.addEventListener("click", handleClickOutside));
onUnmounted(() => document.removeEventListener("click", handleClickOutside));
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
  gap: var(--space-2);
  background: color-mix(in srgb, var(--accent-primary) 12%, transparent);
  color: var(--accent-primary);
  border: none;
  font-family: var(--font-sans);
  font-weight: var(--weight-medium);
  font-size: var(--text-sm);
  padding: var(--space-1) var(--space-4);
  border-radius: var(--radius-blob-xs);
  cursor: pointer;
  transition: background 0.15s;
  text-decoration: none;
}

.village-pill:hover {
  background: color-mix(in srgb, var(--accent-primary) 18%, transparent);
}

.village-pill-create {
  gap: var(--space-1);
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
  padding: var(--space-6) var(--space-5);
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.village-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: var(--space-2) var(--space-4);
  border: none;
  background: none;
  font-family: var(--font-sans);
  font-size: var(--text-base);
  font-weight: var(--weight-normal);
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
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--accent-text-muted);
  margin-left: var(--space-5);
}

.village-option-manage {
  margin-top: var(--space-1);
  padding-top: var(--space-3);
  border-top: 1px solid color-mix(in srgb, var(--accent-primary) 12%, transparent);
  font-size: var(--text-sm);
  color: var(--accent-text-muted);
}
</style>
