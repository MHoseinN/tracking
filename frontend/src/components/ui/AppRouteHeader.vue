<template>
  <header class="app-shell__page-heading">
    <h1>{{ String(title || route.meta.title || '').trim() }}</h1>
    <div v-if="$slots.default" class="app-route-actions">
      <slot />
    </div>
  </header>
</template>

<script setup>
import { useRoute } from 'vue-router';

defineProps({
  title: { type: String, default: '' }
});

const route = useRoute();
</script>
