<script setup lang="ts">
import { computed } from "vue";
import { cn } from "@/lib/utils";

const props = withDefaults(
	defineProps<{
		value: number;
		max?: number;
		class?: string;
	}>(),
	{
		max: 100,
	},
);

const percentage = computed(() => Math.min(100, Math.max(0, (props.value / props.max) * 100)));
</script>

<template>
  <div :class="cn('h-2 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--accent-primary)_15%,transparent)]', props.class)">
    <div
      class="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-300 ease-out"
      :style="{ width: `${percentage}%` }"
    />
  </div>
</template>
