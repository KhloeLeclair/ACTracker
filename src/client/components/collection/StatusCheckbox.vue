<script setup lang="ts">
import { computed } from 'vue'
import { Check, Circle, ChevronRight } from 'lucide-vue-next'
import { CATEGORY_STATUSES, STATUS_LABELS } from '@shared/constants'
import type { ItemCategory, CollectionStatus } from '@shared/types'

const props = defineProps<{
  category: ItemCategory
  status: CollectionStatus | undefined
  readonly?: boolean
}>()

const emit = defineEmits<{
  cycle: []
}>()

const statuses = computed(() => CATEGORY_STATUSES[props.category])
const label = computed(() => props.status ? STATUS_LABELS[props.status] : null)
const isMaxStatus = computed(() => {
  if (!props.status) return false
  return props.status === statuses.value[statuses.value.length - 1]
})
</script>

<template>
  <button
    class="status-checkbox"
    :class="{
      checked: !!status,
      'max-status': isMaxStatus,
      readonly: readonly,
    }"
    :title="label ?? 'Not collected'"
    :disabled="readonly"
    @click.stop="emit('cycle')"
  >
    <Check v-if="status" :size="14" />
    <Circle v-else :size="14" />
  </button>
</template>

<style scoped>
.status-checkbox {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: var(--radius-sm);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 25%, transparent);
  background: none;
  color: var(--accent-text-muted);
  cursor: pointer;
  flex-shrink: 0;
  transition: all 0.15s;
}

.status-checkbox:hover:not(.readonly) {
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.status-checkbox.checked {
  background: color-mix(in srgb, var(--accent-primary) 15%, transparent);
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.status-checkbox.max-status {
  background: var(--accent-primary);
  border-color: var(--accent-primary);
  color: white;
}

.status-checkbox.readonly {
  cursor: default;
  opacity: 0.7;
}
</style>
