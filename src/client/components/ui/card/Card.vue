<script setup lang="ts">
import { cn } from "@/lib/utils";

const props = defineProps<{
	class?: string;
}>();
</script>

<template>
  <div :class="cn('blob-panel bg-[var(--accent-surface)] transition-[filter]', props.class)">
    <slot />
  </div>
</template>
