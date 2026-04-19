<script setup lang="ts">
import PatternFlag from "@/components/ui/PatternFlag.vue";
import { useVillageStore } from "@/stores/village";
import { useVillageCacheStore } from "@/stores/villageCache";
import { ChevronDown } from "lucide-vue-next";
import { computed, onMounted, onUnmounted, ref } from "vue";

const props = defineProps<{
	villageId: string | null;
	flagPattern: string | null;
	villageName: string | null;
}>();

const emit = defineEmits<{
	switch: [villageId: string];
}>();

const villageStore = useVillageStore();
const villageCache = useVillageCacheStore();

const open = ref(false);
const rootRef = ref<HTMLElement | null>(null);

/** Show the popover only when the user has villages to switch between.
 *  Single-village users still get the flag-as-link behavior preserved
 *  through the "Go to village" row. */
const hasOptions = computed(() => villageStore.villages.length > 0);

function toggle() {
	if (!hasOptions.value) return;
	open.value = !open.value;
}

function close() {
	open.value = false;
}

function handleSelect(id: string) {
	close();
	if (id === props.villageId) return;
	emit("switch", id);
}

function handleClickOutside(e: MouseEvent) {
	if (rootRef.value && !rootRef.value.contains(e.target as Node)) {
		close();
	}
}

function handleKey(e: KeyboardEvent) {
	if (e.key === "Escape") close();
}

onMounted(() => {
	document.addEventListener("click", handleClickOutside);
	document.addEventListener("keydown", handleKey);
});
onUnmounted(() => {
	document.removeEventListener("click", handleClickOutside);
	document.removeEventListener("keydown", handleKey);
});

function flagForVillage(id: string): string | null {
	return villageCache.getVillage(id)?.flagPattern ?? null;
}
</script>

<template>
	<div ref="rootRef" class="village-switcher">
		<button
			type="button"
			class="switcher-trigger"
			:class="{ open, 'has-options': hasOptions, 'no-flag': !flagPattern }"
			:title="hasOptions ? `Switch from ${villageName ?? 'village'}` : (villageName ?? '')"
			:disabled="!hasOptions"
			@click.stop="toggle"
		>
			<span v-if="hasOptions" class="switcher-chevron">
				<ChevronDown :size="22" />
			</span>
			<PatternFlag v-if="flagPattern" :pattern="flagPattern" :size="4" />
		</button>

		<Transition name="switcher-pop">
			<div v-if="open" class="switcher-popover-shadow">
				<div class="switcher-popover">
					<div class="switcher-header">Switch village</div>
					<button
						v-for="v in villageStore.villages"
						:key="v.id"
						type="button"
						class="switcher-option"
						:class="{ active: v.id === villageId }"
						@click="handleSelect(v.id)"
					>
						<span class="switcher-option-flag">
							<PatternFlag
								v-if="flagForVillage(v.id)"
								:pattern="flagForVillage(v.id)!"
								:size="2"
							/>
						</span>
						<span class="switcher-option-name">{{ v.name }}</span>
						<span class="switcher-option-hem">
							{{ v.hemisphere === "north" ? "N" : "S" }}
						</span>
					</button>
				</div>
			</div>
		</Transition>
	</div>
</template>

<style scoped>
.village-switcher {
	position: relative;
	flex-shrink: 0;
}

.switcher-trigger {
	display: inline-flex;
	align-items: center;
	gap: var(--space-2);
	padding: 0;
	background: none;
	border: none;
	border-radius: var(--radius-sm);
	cursor: pointer;
	transition: transform 0.15s;
	color: var(--accent-text-muted);
	position: relative;
}

.switcher-trigger[disabled] {
	cursor: default;
}

.switcher-trigger.has-options:hover,
.switcher-trigger.open {
	transform: scale(1.05);
	color: var(--accent-primary);
}

.switcher-chevron {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: var(--space-2);
	margin: calc(-1 * var(--space-2)) 0;
	border-radius: var(--radius-full);
	transition: transform 0.2s ease, opacity 0.15s, background-color 0.15s;
	opacity: 0.7;
}

.switcher-trigger.has-options:hover .switcher-chevron {
	background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
}

/* On wide viewports, float the chevron into the margin to the left of
 * the page's content column so it doesn't push the flag/title rightward.
 * The trigger stays the click target — chevron is absolutely positioned
 * relative to it. */
@media (min-width: 900px) {
	.switcher-trigger:not(.no-flag) .switcher-chevron {
		position: absolute;
		right: calc(100% + var(--space-2));
		top: 50%;
		transform: translateY(-25%);
	}

	.switcher-trigger.open:not(.no-flag) .switcher-chevron {
		transform: translateY(-25%) rotate(180deg);
	}
}

.switcher-trigger.has-options:hover .switcher-chevron,
.switcher-trigger.open .switcher-chevron {
	opacity: 1;
}

.switcher-trigger.open .switcher-chevron {
	transform: rotate(180deg);
}

.switcher-popover-shadow {
	position: absolute;
	top: calc(100% + 0.4rem);
	left: 0;
	z-index: 50;
	filter: drop-shadow(0 8px 24px rgba(0, 0, 0, 0.18));
}

.switcher-popover {
	min-width: 14rem;
	background: var(--accent-surface);
	clip-path: url(#blob-modal);
	padding: var(--space-5) var(--space-4);
	display: flex;
	flex-direction: column;
	gap: 0.15rem;
}

.switcher-header {
	font-size: var(--text-2xs);
	font-weight: var(--weight-bold);
	text-transform: uppercase;
	letter-spacing: 0.04em;
	color: var(--accent-text-muted);
	padding: var(--space-1) var(--space-3) var(--space-2) var(--space-3);
}

.switcher-option {
	display: flex;
	align-items: center;
	gap: var(--space-3);
	width: 100%;
	padding: var(--space-2) var(--space-3);
	border: none;
	background: none;
	font-family: var(--font-sans);
	font-size: var(--text-sm);
	font-weight: var(--weight-normal);
	color: var(--accent-text);
	text-align: left;
	cursor: pointer;
	border-radius: var(--radius-sm);
	transition: background-color 0.15s, color 0.15s;
}

.switcher-option:hover {
	background: color-mix(in srgb, var(--accent-primary) 10%, transparent);
	color: var(--accent-primary);
}

.switcher-option.active {
	background: color-mix(in srgb, var(--accent-primary) 15%, transparent);
	color: var(--accent-primary);
	font-weight: var(--weight-medium);
}

.switcher-option-flag {
	display: inline-flex;
	flex-shrink: 0;
	border-radius: var(--radius-xs);
	overflow: hidden;
	width: 1.4rem;
	height: 1.4rem;
	align-items: center;
	justify-content: center;
}

.switcher-option-name {
	flex: 1;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.switcher-option-hem {
	font-size: var(--text-2xs);
	font-weight: var(--weight-medium);
	color: var(--accent-text-muted);
}

.switcher-pop-enter-active,
.switcher-pop-leave-active {
	transition: opacity 0.12s ease, transform 0.12s ease;
	transform-origin: top left;
}

.switcher-pop-enter-from,
.switcher-pop-leave-to {
	opacity: 0;
	transform: scale(0.96) translateY(-4px);
}
</style>
