<script setup lang="ts">
import { DEFAULT_EXCLUDED_CATEGORIES } from "@shared/constants";
import type { ItemCategory } from "@shared/types";
import { computed, ref, watch } from "vue";
import { getCollectionGroups } from "@/lib/collection-tree";

type Group = ReturnType<typeof getCollectionGroups>[number];
type Child = Group["children"][number];

const props = defineProps<{
	/** Current excluded list — null means "use defaults". */
	excludedCategories: ItemCategory[] | null;
}>();

const groups = computed(() => getCollectionGroups());

const excluded = ref(new Set<ItemCategory>(props.excludedCategories ?? DEFAULT_EXCLUDED_CATEGORIES));

watch(
	() => props.excludedCategories,
	(v) => {
		excluded.value = new Set(v ?? DEFAULT_EXCLUDED_CATEGORIES);
	},
);

function getExcluded(): ItemCategory[] {
	return [...excluded.value];
}

defineExpose({ getExcluded });

function isChildTracked(child: Child): boolean {
	return child.itemCategories.every((cat) => !excluded.value.has(cat));
}

function isChildPartial(child: Child): boolean {
	if (child.itemCategories.length <= 1) return false;
	const tracked = child.itemCategories.filter((c) => !excluded.value.has(c));
	return tracked.length > 0 && tracked.length < child.itemCategories.length;
}

function toggleChild(child: Child) {
	const allTracked = isChildTracked(child);
	for (const cat of child.itemCategories) {
		if (allTracked) excluded.value.add(cat);
		else excluded.value.delete(cat);
	}
	excluded.value = new Set(excluded.value);
}

function isGroupFullyTracked(group: Group): boolean {
	return group.children.every((c) => isChildTracked(c));
}

function isGroupPartiallyTracked(group: Group): boolean {
	const cats = group.children.flatMap((c) => c.itemCategories);
	const tracked = cats.filter((c) => !excluded.value.has(c));
	return tracked.length > 0 && tracked.length < cats.length;
}

function toggleGroup(group: Group) {
	const cats = group.children.flatMap((c) => c.itemCategories);
	const allTracked = isGroupFullyTracked(group);
	for (const cat of cats) {
		if (allTracked) excluded.value.add(cat);
		else excluded.value.delete(cat);
	}
	excluded.value = new Set(excluded.value);
}
</script>

<template>
	<div class="category-tracking">
		<div v-for="group in groups" :key="group.node.id" class="tracking-group">
			<label class="tracking-row group-row">
				<input
					type="checkbox"
					:checked="isGroupFullyTracked(group)"
					:indeterminate="isGroupPartiallyTracked(group)"
					class="tracking-check"
					@change="toggleGroup(group)"
				/>
				<span class="tracking-label group-label">{{ group.node.label }}</span>
			</label>
			<div class="tracking-children">
				<label
					v-for="child in group.children"
					:key="child.node.id"
					class="tracking-row"
				>
					<input
						type="checkbox"
						:checked="isChildTracked(child)"
						:indeterminate="isChildPartial(child)"
						class="tracking-check"
						@change="toggleChild(child)"
					/>
					<span class="tracking-label">{{ child.node.label }}</span>
				</label>
			</div>
		</div>
	</div>
</template>

<style scoped>
.category-tracking {
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: var(--space-4) var(--space-6);
}

.tracking-group {
	display: flex;
	flex-direction: column;
	gap: var(--space-1);
}

.tracking-row {
	display: flex;
	align-items: center;
	gap: var(--space-3);
	cursor: pointer;
	padding: var(--space-1) 0;
}

.tracking-check {
	accent-color: var(--accent-primary);
	width: 1rem;
	height: 1rem;
	flex-shrink: 0;
	cursor: pointer;
}

.tracking-label {
	font-size: var(--text-sm);
	font-weight: var(--weight-normal);
	color: var(--accent-text);
}

.group-label {
	font-weight: var(--weight-bold);
	font-size: var(--text-sm);
}

.tracking-children {
	display: flex;
	flex-direction: column;
	padding-left: var(--space-7);
}
</style>
