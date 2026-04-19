<script setup lang="ts">
import { X } from "lucide-vue-next";
import { onMounted, onUnmounted, watch } from "vue";

const props = defineProps<{
	open: boolean;
	/** Opt into a wider max-width. Intended for reference modals that show
	 *  two columns of content side-by-side on desktop (e.g. ItemDetailModal);
	 *  everything else should leave this off to get the default 32rem width. */
	wide?: boolean;
}>();

const emit = defineEmits<{
	close: [];
}>();

function onKeydown(e: KeyboardEvent) {
	if (e.key === "Escape") emit("close");
}

watch(
	() => props.open,
	(open) => {
		if (open) {
			document.body.style.overflow = "hidden";
		} else {
			document.body.style.overflow = "";
		}
	},
);

onMounted(() => document.addEventListener("keydown", onKeydown));
onUnmounted(() => {
	document.removeEventListener("keydown", onKeydown);
	document.body.style.overflow = "";
});
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="open" class="modal-overlay" @click.self="emit('close')">
        <div class="modal-shadow" :class="{ wide }">
          <div class="modal-content">
            <div class="modal-actions">
              <!-- Per-modal extras (e.g. ItemDetailModal's Nookipedia link)
                   render to the left of the canonical close button. -->
              <slot name="actions" />
              <button class="modal-close" @click="emit('close')">
                <X :size="18" />
              </button>
            </div>
            <slot />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style>
.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.4);
  padding: var(--space-9);
}

.modal-shadow {
  filter: drop-shadow(0 12px 32px rgba(107, 79, 46, 0.2));
  max-width: 36rem;
  width: 100%;
  max-height: calc(100vh - 4rem);
}

.modal-shadow.wide {
  max-width: 56rem;
}

[data-theme="dark"] .modal-shadow {
  filter: drop-shadow(0 12px 32px rgba(0, 0, 0, 0.5));
}

.modal-content {
  background: var(--accent-surface);
  clip-path: url(#blob-modal);
  padding: var(--space-9) var(--space-8);
  overflow-y: auto;
  max-height: calc(100vh - 4rem);
  position: relative;
}

/* Shared container for the close button + any slotted action extras.
 * Absolutely positioned so it floats over content without shifting the
 * header's layout, and laid out as a flex row so extras stack to the left
 * of the close button with a consistent gap. */
.modal-actions {
  position: absolute;
  top: 1.25rem;
  right: 1.25rem;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  z-index: 1;
}

.modal-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  color: var(--accent-text-muted);
  cursor: pointer;
  padding: var(--space-1);
  border-radius: var(--radius-sm);
  transition: color 0.15s, background 0.15s;
}

.modal-close:hover {
  color: var(--accent-text);
  background: color-mix(in srgb, var(--accent-text-muted) 10%, transparent);
}

/* Modal transitions */
.modal-enter-active {
  transition: opacity 0.2s ease;
}
.modal-enter-active .modal-shadow {
  animation: ac-pop-in 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) both;
}
.modal-leave-active {
  transition: opacity 0.15s ease;
}
.modal-leave-to {
  opacity: 0;
}
</style>
