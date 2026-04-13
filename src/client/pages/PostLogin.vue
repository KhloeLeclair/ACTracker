<script setup lang="ts">
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useVillageStore } from '@/stores/village'

const router = useRouter()
const villageStore = useVillageStore()

onMounted(async () => {
  if (!villageStore.loaded) {
    await villageStore.fetchVillages()
  }
  if (villageStore.hasVillages) {
    router.replace('/dashboard')
  } else {
    router.replace('/villages')
  }
})
</script>

<template>
  <div />
</template>
