<script setup lang="ts">
import { ref } from 'vue'
import { Search, X } from 'lucide-vue-next'

/** Shared text-search box: icon + input + inline clear button.
 *
 *  Replaces the copy-pasted `.search-box` markup and CSS that previously
 *  lived in Collection.vue, Search.vue, and IconPickerModal.vue. Kept deliberately
 *  minimal — consumers that need extra affordances (result dropdowns,
 *  category selectors) should compose around it rather than extend it. */
defineProps<{
  modelValue: string
  placeholder?: string
  autofocus?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const inputEl = ref<HTMLInputElement | null>(null)

function onInput(e: Event) {
  emit('update:modelValue', (e.target as HTMLInputElement).value)
}

function clear() {
  emit('update:modelValue', '')
  inputEl.value?.focus()
}

defineExpose({ focus: () => inputEl.value?.focus() })
</script>

<template>
  <div class="search-input-box">
    <Search :size="16" class="search-input-icon" />
    <input
      ref="inputEl"
      :value="modelValue"
      type="text"
      :placeholder="placeholder ?? 'Search...'"
      class="search-input-field"
      :autofocus="autofocus"
      @input="onInput"
    />
    <button
      v-if="modelValue"
      type="button"
      class="search-input-clear"
      title="Clear search"
      @click="clear"
    >
      <X :size="14" />
    </button>
  </div>
</template>

<style scoped>
.search-input-box {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  background: var(--accent-surface);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 15%, transparent);
  border-radius: var(--radius-md);
  padding: 0 var(--space-2) 0 var(--space-4);
  flex: 1;
  min-width: 10rem;
  transition: border-color 0.15s;
}

.search-input-box:focus-within {
  border-color: var(--accent-primary);
}

.search-input-icon {
  color: var(--accent-text-muted);
  flex-shrink: 0;
}

.search-input-field {
  flex: 1;
  min-width: 0;
  border: none;
  background: none;
  outline: none;
  font-family: var(--font-sans);
  font-size: var(--text-base);
  font-weight: var(--weight-normal);
  color: var(--accent-text);
  padding: var(--space-2) 0;
}

.search-input-field::placeholder {
  color: var(--accent-text-muted);
  opacity: 0.6;
}

.search-input-clear {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  align-self: stretch;
  background: none;
  border: none;
  color: var(--accent-text-muted);
  cursor: pointer;
  padding: 0 var(--space-2);
  border-radius: var(--radius-sm);
  transition: color 0.15s, background 0.15s;
}

.search-input-clear:hover {
  color: var(--accent-text);
  background: color-mix(in srgb, var(--accent-text-muted) 15%, transparent);
}
</style>
