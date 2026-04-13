<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import { deserializePattern, patternToDataUrl } from '@/lib/pattern-renderer'

const props = defineProps<{
  pattern: string // serialized PatternData JSON
  size?: number   // CSS size in rem (default 4)
}>()

const dataUrl = ref<string | null>(null)

function render() {
  try {
    const patternData = deserializePattern(props.pattern)
    dataUrl.value = patternToDataUrl(patternData)
  } catch {
    dataUrl.value = null
  }
}

watch(() => props.pattern, render)
onMounted(render)
</script>

<template>
  <img
    v-if="dataUrl"
    :src="dataUrl"
    alt="Island flag"
    class="pattern-flag"
    :style="{ width: `${size ?? 4}rem`, height: `${size ?? 4}rem` }"
  />
</template>

<style scoped>
.pattern-flag {
  border-radius: var(--radius-sm);
  image-rendering: auto; /* xBR already smoothed — let browser do final scaling */
  flex-shrink: 0;
}
</style>
