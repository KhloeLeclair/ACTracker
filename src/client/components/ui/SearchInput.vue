<script setup lang="ts">
import { Search, X } from "lucide-vue-next";
import { computed, nextTick, ref } from "vue";

/** Shared text-search box: icon + input + inline clear button + optional
 *  tag autocomplete dropdown.
 *
 *  Replaces the copy-pasted `.search-box` markup and CSS that previously
 *  lived in Collection.vue, Search.vue, and IconPickerModal.vue. Consumers
 *  opt into autocomplete by passing a `getSuggestions` callback — the
 *  component is deliberately decoupled from the item-search module so it
 *  stays reusable (the callback owns all domain knowledge). */

/** A single autocomplete suggestion. `value` is the full replacement for
 *  the current token; `label` is what's rendered in the dropdown row. */
export interface SearchSuggestion {
	label: string;
	value: string;
	/** Optional grouping/descriptor, e.g. "color" or "theme" — rendered as
	 *  a subtle right-aligned tag in the dropdown row. */
	kind?: string;
}

/** Context the suggestion callback receives. `tokenStart`/`tokenEnd` mark
 *  the character range inside `value` that should be replaced when a
 *  suggestion is picked. */
export interface SuggestionContext {
	value: string;
	cursor: number;
	tokenStart: number;
	tokenEnd: number;
	token: string;
}

const props = defineProps<{
	modelValue: string;
	placeholder?: string;
	autofocus?: boolean;
	/** When provided, enables the autocomplete dropdown. Called on every
	 *  keystroke with the current input state and expected to return a
	 *  list of suggestions (or an empty list to hide the dropdown). */
	getSuggestions?: (context: SuggestionContext) => SearchSuggestion[];
}>();

const emit = defineEmits<{
	"update:modelValue": [value: string];
}>();

const inputEl = ref<HTMLInputElement | null>(null);

// Autocomplete dropdown state
const suggestions = ref<SearchSuggestion[]>([]);
const dropdownOpen = ref(false);
const activeIndex = ref(0);
const currentTokenRange = ref<{ start: number; end: number }>({ start: 0, end: 0 });

/** Find the whitespace-delimited token containing the given cursor
 *  position. Returns the token substring plus its start/end indices so
 *  the picker knows what range to replace when the user selects a
 *  suggestion. */
function tokenAtCursor(value: string, cursor: number) {
	let start = cursor;
	while (start > 0 && !/\s/.test(value[start - 1])) start--;
	let end = cursor;
	while (end < value.length && !/\s/.test(value[end])) end++;
	return { token: value.slice(start, end), start, end };
}

function refreshSuggestions() {
	if (!props.getSuggestions || !inputEl.value) {
		suggestions.value = [];
		dropdownOpen.value = false;
		return;
	}
	const cursor = inputEl.value.selectionStart ?? props.modelValue.length;
	const range = tokenAtCursor(props.modelValue, cursor);
	currentTokenRange.value = { start: range.start, end: range.end };
	const items = props.getSuggestions({
		value: props.modelValue,
		cursor,
		tokenStart: range.start,
		tokenEnd: range.end,
		token: range.token,
	});
	suggestions.value = items;
	dropdownOpen.value = items.length > 0;
	activeIndex.value = 0;
}

function onInput(e: Event) {
	emit("update:modelValue", (e.target as HTMLInputElement).value);
	// Wait a tick so the v-model push propagates into props before we
	// recompute suggestions — otherwise we'd be reading the pre-keystroke
	// state on the first character typed.
	nextTick(refreshSuggestions);
}

function onKeydown(e: KeyboardEvent) {
	if (!dropdownOpen.value || suggestions.value.length === 0) {
		if (e.key === "Escape" && props.modelValue) {
			// Escape with no dropdown: let the parent handle (some pages
			// use escape to close modals). Don't preventDefault.
		}
		return;
	}
	if (e.key === "ArrowDown") {
		e.preventDefault();
		activeIndex.value = (activeIndex.value + 1) % suggestions.value.length;
	} else if (e.key === "ArrowUp") {
		e.preventDefault();
		activeIndex.value =
			(activeIndex.value - 1 + suggestions.value.length) % suggestions.value.length;
	} else if (e.key === "Enter" || e.key === "Tab") {
		const pick = suggestions.value[activeIndex.value];
		if (pick) {
			e.preventDefault();
			applySuggestion(pick);
		}
	} else if (e.key === "Escape") {
		e.preventDefault();
		dropdownOpen.value = false;
	}
}

function applySuggestion(pick: SearchSuggestion) {
	const { start, end } = currentTokenRange.value;
	const before = props.modelValue.slice(0, start);
	const after = props.modelValue.slice(end);
	// Kind-prefix completions (values ending in `:`) expect the user to
	// immediately type the value, so leave the cursor tight against the
	// colon with no trailing space. Full completions at the end of the
	// input get a trailing space so the user can jump straight to typing
	// another clause without hitting space first.
	const isKindPrefix = pick.value.endsWith(":");
	const joiner = !isKindPrefix && after.length === 0 ? " " : "";
	const next = `${before}${pick.value}${joiner}${after}`;
	emit("update:modelValue", next);
	dropdownOpen.value = false;
	// Restore focus + put the cursor just after the inserted value so the
	// user can keep typing. Tick delay lets Vue flush the v-model update.
	nextTick(() => {
		if (!inputEl.value) return;
		inputEl.value.focus();
		const caret = start + pick.value.length + joiner.length;
		inputEl.value.setSelectionRange(caret, caret);
		// After inserting, refresh suggestions for the new cursor position
		// so e.g. picking `color:` immediately shows color values.
		refreshSuggestions();
	});
}

function onFocus() {
	refreshSuggestions();
}

function onBlur() {
	// Small delay so clicking a suggestion row can complete before the
	// dropdown disappears (pointerdown → mousedown → focusout race).
	setTimeout(() => {
		dropdownOpen.value = false;
	}, 150);
}

function clear() {
	emit("update:modelValue", "");
	dropdownOpen.value = false;
	inputEl.value?.focus();
}

function isActive(idx: number) {
	return idx === activeIndex.value;
}

const showDropdown = computed(
	() => dropdownOpen.value && suggestions.value.length > 0,
);

defineExpose({ focus: () => inputEl.value?.focus() });
</script>

<template>
  <div class="search-input-box">
    <Search :size="16" class="search-input-icon" />
    <input
      ref="inputEl"
      :value="modelValue"
      type="text"
      :placeholder="placeholder ?? 'Search...'"
      class="search-input-field"
      :autofocus="autofocus"
      autocomplete="off"
      spellcheck="false"
      @input="onInput"
      @keydown="onKeydown"
      @focus="onFocus"
      @blur="onBlur"
    />
    <button
      v-if="modelValue"
      type="button"
      class="search-input-clear"
      title="Clear search"
      @click="clear"
    >
      <X :size="14" />
    </button>

    <div v-if="showDropdown" class="search-input-suggestions" role="listbox">
      <button
        v-for="(sugg, idx) in suggestions"
        :key="`${idx}-${sugg.value}`"
        type="button"
        class="search-input-suggestion"
        :class="{ active: isActive(idx) }"
        role="option"
        :aria-selected="isActive(idx)"
        @mousedown.prevent="applySuggestion(sugg)"
        @mouseenter="activeIndex = idx"
      >
        <span class="search-input-suggestion-label">{{ sugg.label }}</span>
        <span v-if="sugg.kind" class="search-input-suggestion-kind">{{ sugg.kind }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.search-input-box {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  background: var(--accent-surface);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 15%, transparent);
  border-radius: var(--radius-md);
  padding: 0 var(--space-2) 0 var(--space-4);
  flex: 1;
  min-width: 10rem;
  transition: border-color 0.15s;
  position: relative;
}

.search-input-box:focus-within {
  border-color: var(--accent-primary);
}

.search-input-icon {
  color: var(--accent-text-muted);
  flex-shrink: 0;
}

.search-input-field {
  flex: 1;
  min-width: 0;
  border: none;
  background: none;
  outline: none;
  font-family: var(--font-sans);
  font-size: var(--text-base);
  font-weight: var(--weight-normal);
  color: var(--accent-text);
  padding: var(--space-2) 0;
}

.search-input-field::placeholder {
  color: var(--accent-text-muted);
  opacity: 0.6;
}

.search-input-clear {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  align-self: stretch;
  background: none;
  border: none;
  color: var(--accent-text-muted);
  cursor: pointer;
  padding: 0 var(--space-2);
  border-radius: var(--radius-sm);
  transition: color 0.15s, background 0.15s;
}

.search-input-clear:hover {
  color: var(--accent-text);
  background: color-mix(in srgb, var(--accent-text-muted) 15%, transparent);
}

/* Autocomplete dropdown — anchored below the input, full-width. */
.search-input-suggestions {
  position: absolute;
  top: calc(100% + 0.4rem);
  left: 0;
  right: 0;
  max-height: 18rem;
  overflow-y: auto;
  background: var(--accent-surface);
  border: 2px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  border-radius: var(--radius-md);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
  padding: var(--space-1);
  z-index: 50;
}

.search-input-suggestion {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  padding: var(--space-2) var(--space-3);
  background: none;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--accent-text);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  text-align: left;
  cursor: pointer;
}

.search-input-suggestion.active {
  background: color-mix(in srgb, var(--accent-primary) 14%, transparent);
}

.search-input-suggestion-label {
  flex: 1;
  font-weight: var(--weight-medium);
  text-transform: capitalize;
}

.search-input-suggestion-kind {
  font-size: var(--text-xs);
  font-weight: var(--weight-normal);
  color: var(--accent-text-muted);
  padding: 0.1rem var(--space-2);
  background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
  border-radius: var(--radius-sm);
}
</style>
