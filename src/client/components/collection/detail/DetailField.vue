<script setup lang="ts">
/** One label/value pair inside a `DetailGrid`. Renders two sibling
 *  elements (`<dt>` + `<dd>`) via a Vue fragment so the grid's direct
 *  children are still `dt`/`dd` and the grid's auto-flow places them
 *  correctly. Pass the value via the default slot (for rich content) or
 *  the `value` prop (for simple scalars). */
defineProps<{
	label: string;
	/** Optional scalar value — used when no default slot is supplied. */
	value?: string | number | null;
}>();
</script>

<template>
  <dt>{{ label }}</dt>
  <dd><slot>{{ value }}</slot></dd>
</template>
