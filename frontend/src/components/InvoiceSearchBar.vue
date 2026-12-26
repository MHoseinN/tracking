<template>
  <div class="app-filter-bar invoice-search-bar">
    <div class="grid min-w-0 flex-1 gap-1.5 md:grid-cols-2 lg:grid-cols-3">
      <label v-if="showTextInput" class="app-filter-field">
        <span class="app-filter-label">جست‌وجوی مشتری</span>
        <input :value="textModelValue" type="search" :placeholder="textPlaceholder" class="app-filter-control"
          @input="$emit('update:textModelValue', $event.target.value)" />
      </label>
      <label class="app-filter-field">
        <span class="app-filter-label">تاریخ</span>
        <JalaliDatePicker :model-value="dateModelValue" input-class="app-filter-control"
          @update:modelValue="$emit('update:dateModelValue', $event)" />
      </label>
      <label class="app-filter-field">
        <span class="app-filter-label">وضعیت فاکتور</span>
        <CustomSelect :model-value="filterModelValue" :options="filterOptions" trigger-class="app-filter-control"
          @update:model-value="$emit('update:filterModelValue', $event)" />
      </label>
    </div>
    <div v-if="hasValue" class="flex shrink-0 justify-end">
      <button type="button" class="app-button-secondary" @click="$emit('clear')">پاک‌کردن فیلترها</button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import CustomSelect from './CustomSelect.vue';
import JalaliDatePicker from './JalaliDatePicker.vue';

const props = defineProps({
  textModelValue: { type: String, default: '' },
  dateModelValue: { type: String, default: '' },
  filterModelValue: { type: String, default: 'all' },
  textPlaceholder: { type: String, default: 'جستجو' },
  showTextInput: { type: Boolean, default: true },
  searchIcon: { type: Boolean, default: true },
  filterOptions: {
    type: Array,
    default: () => ([
      { label: 'همه حساب‌ها', value: 'all' },
      { label: 'ارسال نشده', value: 'not_shipped' },
      { label: 'تسویه نشده', value: 'unsettled' }
    ])
  }
});

defineEmits(['update:textModelValue', 'update:dateModelValue', 'update:filterModelValue', 'clear']);

const hasValue = computed(() => Boolean(props.textModelValue?.trim() || props.dateModelValue));
</script>

<style scoped>
:deep(.app-filter-control),
:deep(.jalali-picker__input) {
  height: 2.25rem;
  min-height: 2.25rem;
  font-size: .75rem;
}

:deep(.app-filter-control) { padding-inline: .55rem; }
:deep(.jalali-picker__input) { padding-inline: 1.65rem; }

@media (min-width: 1024px) {
  .invoice-search-bar { flex-direction: row; align-items: flex-end; }
  .invoice-search-bar .app-button-secondary { min-height: 2.25rem; padding-block: 0; }
}
</style>
