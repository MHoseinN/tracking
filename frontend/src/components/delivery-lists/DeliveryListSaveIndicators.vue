<template>
  <span v-if="listNumber" class="draft-id-badge">شماره لیست {{ listNumber }}</span>
  <span v-if="statusText" class="draft-save-status" :class="statusClass" role="status" aria-live="polite">{{ statusText }}</span>
</template>

<script setup>
defineProps({
  listNumber: { type: [String, Number], default: '' },
  statusText: { type: String, default: '' },
  statusClass: { type: String, default: '' }
});
</script>

<style scoped>
.draft-id-badge {
  border: 1px solid #b8ddce;
  border-radius: 999px;
  background: #eaf7f0;
  padding: .3rem .5rem;
  color: #0f6b53;
  font-size: .66rem;
  font-weight: 900;
  white-space: nowrap;
}

.draft-save-status {
  border-radius: .55rem;
  padding: .4rem .5rem;
  font-size: .66rem;
  font-weight: 800;
  white-space: nowrap;
}
</style>
