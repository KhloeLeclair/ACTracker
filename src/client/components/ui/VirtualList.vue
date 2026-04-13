<script setup lang="ts" generic="T">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useWindowVirtualizer } from '@tanstack/vue-virtual'

const props = withDefaults(defineProps<{
  items: T[]
  itemHeight: number
  gap?: number
}>(), {
  gap: 4,
})

const containerRef = ref<HTMLElement | null>(null)

const virtualizer = useWindowVirtualizer(computed(() => ({
  count: props.items.length,
  estimateSize: () => props.itemHeight + props.gap,
  overscan: 15,
})))

const virtualRows = computed(() => virtualizer.value.getVirtualItems())
const totalHeight = computed(() => virtualizer.value.getTotalSize())
</script>

<template>
  <div ref="containerRef" :style="{ height: `${totalHeight}px`, position: 'relative' }">
    <div
      v-for="virtualRow in virtualRows"
      :key="virtualRow.key"
      :style="{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: `${props.itemHeight}px`,
        transform: `translateY(${virtualRow.start - virtualizer.options.scrollMargin}px)`,
      }"
    >
      <slot :item="items[virtualRow.index]" :index="virtualRow.index" />
    </div>
  </div>
</template>
