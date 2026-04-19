<script setup lang="ts">
/** Root wrapper for a detail tab panel — stacks its child sections
 *  vertically with the shared section gap. Tabs that only need the
 *  default vertical-flow layout should wrap their content in this
 *  instead of redeclaring the same flex/gap CSS. */
</script>

<template>
  <div class="detail-panel">
    <slot />
  </div>
</template>

<style scoped>
.detail-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}
</style>
