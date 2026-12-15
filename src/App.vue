<script setup lang="ts">
import { onMounted } from 'vue'
import ExperiencePrompt from './components/ExperiencePrompt.vue'
import { startDeviceWatch } from './data/device'
import { startSync } from './data/sync'

onMounted(() => {
  startDeviceWatch()
  startSync()
})
</script>

<template>
  <router-view :key="$route.path==='/learn/L3' ? $route.fullPath : $route.path" />
  <ExperiencePrompt />
</template>
