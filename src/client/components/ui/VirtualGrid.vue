<script setup lang="ts" generic="T">
import { useWindowVirtualizer } from "@tanstack/vue-virtual";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";

const props = withDefaults(
	defineProps<{
		items: T[];
		itemHeight: number;
		minItemWidth: number;
		maxColumns?: number;
	}>(),
	{
		maxColumns: 0,
	},
);

const containerRef = ref<HTMLElement | null>(null);
const containerWidth = ref(0);

const columns = computed(() => {
	if (containerWidth.value === 0) return 1;
	const cols = Math.max(1, Math.floor(containerWidth.value / props.minItemWidth));
	return props.maxColumns > 0 ? Math.min(cols, props.maxColumns) : cols;
});

const rowCount = computed(() => Math.ceil(props.items.length / columns.value));

const GAP = 10; // px gap between rows (matches 0.6rem ≈ 10px)

const virtualizer = useWindowVirtualizer(
	computed(() => ({
		count: rowCount.value,
		estimateSize: () => props.itemHeight + GAP,
		overscan: 5,
	})),
);

const virtualRows = computed(() => virtualizer.value.getVirtualItems());
const totalHeight = computed(() => virtualizer.value.getTotalSize());

function getRowItems(rowIndex: number) {
	const start = rowIndex * columns.value;
	const end = Math.min(start + columns.value, props.items.length);
	return props.items.slice(start, end);
}

function updateWidth() {
	if (containerRef.value) {
		containerWidth.value = containerRef.value.clientWidth;
	}
}

let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
	updateWidth();
	resizeObserver = new ResizeObserver(updateWidth);
	if (containerRef.value) resizeObserver.observe(containerRef.value);
});

onUnmounted(() => {
	resizeObserver?.disconnect();
});

watch(
	() => props.items.length,
	() => {
		nextTick(updateWidth);
	},
);
</script>

<template>
  <div ref="containerRef">
    <div
      class="virtual-grid-spacer"
      :style="{ height: `${totalHeight}px`, position: 'relative' }"
    >
      <div
        v-for="virtualRow in virtualRows"
        :key="virtualRow.key"
        class="virtual-grid-row"
        :style="{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: `${props.itemHeight}px`,
          transform: `translateY(${virtualRow.start - virtualizer.options.scrollMargin}px)`,
          gridTemplateColumns: `repeat(${columns}, 1fr)`,
        }"
      >
        <slot
          v-for="(item, i) in getRowItems(virtualRow.index)"
          :key="virtualRow.index * columns + i"
          :item="item"
          :index="virtualRow.index * columns + i"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.virtual-grid-row {
  display: grid;
  gap: var(--space-4);
}
</style>
