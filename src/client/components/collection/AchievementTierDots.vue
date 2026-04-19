<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(
	defineProps<{
		numTiers: number;
		currentTier: number;
		completedTiers?: number[];
		large?: boolean;
	}>(),
	{
		large: false,
	},
);

function isFilled(tierIndex: number): boolean {
	if (props.completedTiers && props.completedTiers.length > 0) {
		return props.completedTiers.includes(tierIndex);
	}
	return tierIndex <= props.currentTier;
}

const filledCount = computed(() => {
	if (props.completedTiers && props.completedTiers.length > 0) {
		return props.completedTiers.length;
	}
	return props.currentTier;
});

const useStagger = computed(() => props.numTiers > 3);
const topRow = computed(() => {
	if (!useStagger.value) return [];
	const indices: number[] = [];
	for (let i = 1; i <= props.numTiers; i += 2) indices.push(i);
	return indices;
});
const bottomRow = computed(() => {
	if (!useStagger.value) return [];
	const indices: number[] = [];
	for (let i = 2; i <= props.numTiers; i += 2) indices.push(i);
	return indices;
});
</script>

<template>
  <div class="tier-dots" :class="{ large }" :title="`${filledCount} / ${numTiers} tiers`">
    <template v-if="!useStagger">
      <span
        v-for="i in numTiers"
        :key="i"
        class="tier-dot"
        :class="{ filled: isFilled(i) }"
      />
    </template>

    <template v-else>
      <div class="tier-stagger">
        <div class="tier-row bottom-row">
          <span
            v-for="i in bottomRow"
            :key="i"
            class="tier-dot"
            :class="{ filled: isFilled(i) }"
          />
        </div>
        <div class="tier-row top-row">
          <span
            v-for="i in topRow"
            :key="i"
            class="tier-dot"
            :class="{ filled: isFilled(i) }"
          />
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.tier-dots {
  display: flex;
  align-items: center;
  justify-content: center;
}

.tier-dots > .tier-dot {
  margin-right: var(--space-1);
}

.tier-dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--accent-primary) 20%, transparent);
  transition: background 0.15s;
  flex-shrink: 0;
}

.tier-dot.filled {
  background: var(--accent-primary);
}

/* Large variant for achievement cards */
.large .tier-dot {
  width: 2rem;
  height: 2rem;
}

.large > .tier-dot {
  margin-right: var(--space-4);
}

.large .tier-row {
  gap: var(--space-4);
}

.large .tier-row.bottom-row {
  padding-left: 1.3rem;
}

.large .tier-stagger {
  gap: var(--space-2);
}

/* Staggered brick layout */
.tier-stagger {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.tier-row {
  display: flex;
  gap: var(--space-1);
}

.tier-row.bottom-row {
  padding-left: var(--space-2);
}
</style>
