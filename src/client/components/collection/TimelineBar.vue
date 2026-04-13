<script setup lang="ts">
import { computed } from 'vue'
import { parseTimeRange, getTimelineSlots } from '@/lib/time-utils'

const props = defineProps<{
  timeString: string
  showNowMarker?: boolean
  compact?: boolean
}>()

const ranges = computed(() => parseTimeRange(props.timeString))
const slots = computed(() => getTimelineSlots(ranges.value))
const nowHour = new Date().getHours()
const nowPercent = computed(() => {
  const now = new Date()
  return ((now.getHours() + now.getMinutes() / 60) / 24) * 100
})
</script>

<template>
  <div class="timeline" :class="{ compact }">
    <div class="timeline-labels" v-if="!compact">
      <span>12 AM</span>
      <span>6 AM</span>
      <span>12 PM</span>
      <span>6 PM</span>
    </div>
    <div class="timeline-bar">
      <div
        v-for="(active, hour) in slots"
        :key="hour"
        class="timeline-slot"
        :class="{ active }"
        :title="`${hour === 0 ? '12' : hour > 12 ? hour - 12 : hour} ${hour < 12 ? 'AM' : 'PM'}`"
      />
      <div
        v-if="showNowMarker"
        class="timeline-now"
        :style="{ left: nowPercent + '%' }"
        title="Now"
      />
    </div>
  </div>
</template>

<style scoped>
.timeline {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.timeline-labels {
  display: flex;
  justify-content: space-between;
  font-size: var(--text-2xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  padding: 0 0.1rem;
}

.timeline-bar {
  display: flex;
  height: 0.5rem;
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: color-mix(in srgb, var(--accent-text-muted) 8%, transparent);
  position: relative;
}

.compact .timeline-bar {
  height: 0.35rem;
}

.timeline-slot {
  flex: 1;
  transition: background 0.15s;
}

.timeline-slot.active {
  background: var(--accent-primary);
}

.timeline-now {
  position: absolute;
  top: -5px;
  bottom: -5px;
  width: 3px;
  background: white;
  border: 1px solid var(--accent-text);
  box-shadow: 0 0 4px rgba(0, 0, 0, 0.3);
  border-radius: 1px;
  z-index: 1;
}
</style>
