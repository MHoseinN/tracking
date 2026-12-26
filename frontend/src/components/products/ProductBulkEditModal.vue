<template>
  <AppModal :is-open="isOpen" title="ویرایش گروهی محصولات" size="xl" :busy="saving"
    description="نام، تگ، دسته‌بندی و قیمت چند محصول را تغییر دهید و همه را با یک دکمه ذخیره کنید."
    body-class="max-h-[74vh] overflow-y-auto" @close="close">
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <input v-model.trim="search" type="search" class="app-input h-9 max-w-md"
          placeholder="جست‌وجوی نام، تگ یا دسته‌بندی" aria-label="جست‌وجوی محصولات" />
        <strong class="text-sm text-emerald-700">{{ changedItems.length.toLocaleString('fa-IR') }} محصول تغییرکرده</strong>
      </div>
      <p v-if="error" role="alert" class="rounded-lg bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700">{{ error }}</p>
      <AppDataTable :column-count="5" :empty="!filteredItems.length" :min-width="850"
        empty-message="محصولی با این جست‌وجو پیدا نشد.">
        <template #head>
          <tr><th>ردیف</th><th>نام محصول</th><th>تگ / نشانه</th><th>دسته‌بندی</th><th>قیمت یک روز (تومان)</th></tr>
        </template>
        <tr v-for="(item, index) in filteredItems" :key="item.id" class="app-table-row"
          :class="isChanged(item) ? 'bg-emerald-50/50' : ''">
          <td class="text-center">{{ (index + 1).toLocaleString('fa-IR') }}</td>
          <td><input v-model="item.name" class="app-input h-10" maxlength="255" :aria-label="`نام ${item.originalName}`" @input="item.name = toPersianDigits($event.target.value)" /></td>
          <td><input v-model="item.tag" class="app-input h-10 text-left" maxlength="100" dir="ltr"
            :aria-label="`تگ ${item.originalName}`" /></td>
          <td><select v-model="item.category_id" class="app-input h-10" :aria-label="`دسته‌بندی ${item.originalName}`">
            <option value="">بدون دسته‌بندی</option>
            <option v-for="category in categories" :key="category.id" :value="String(category.id)">{{ category.label || category.name }}</option>
          </select></td>
          <td><input v-model="item.daily_price_toman" type="number" min="0" step="1000" dir="ltr"
            class="app-input h-10 text-left" :aria-label="`قیمت ${item.originalName}`" /></td>
        </tr>
      </AppDataTable>
    </div>
    <template #footer>
      <AppButton variant="primary" :loading="saving" :disabled="!changedItems.length" @click="prepareSave">ذخیره تغییرات</AppButton>
      <AppButton variant="secondary" :disabled="saving" @click="close">انصراف</AppButton>
    </template>
  </AppModal>
  <ConfirmModal :is-open="confirmSave" title="تأیید ویرایش محصولات"
    :message="`تغییرات ${changedItems.length.toLocaleString('fa-IR')} محصول ذخیره شود؟`"
    confirm-text="بله، ذخیره کن" :loading="saving" @confirm="save" @cancel="confirmSave = false" />
  <ConfirmModal :is-open="confirmDiscard" title="تغییرات ذخیره‌نشده"
    message="تغییرات ذخیره‌نشده کنار گذاشته شوند؟" confirm-text="بله، خارج شو"
    confirm-variant="danger" @confirm="discard" @cancel="confirmDiscard = false" />
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import AppButton from '../ui/AppButton.vue';
import AppDataTable from '../ui/AppDataTable.vue';
import AppModal from '../ui/AppModal.vue';
import ConfirmModal from '../ConfirmModal.vue';
import { normalizeTextDigits, toPersianDigits } from '../../utils/numberSearch';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  products: { type: Array, default: () => [] },
  categories: { type: Array, default: () => [] },
  saving: { type: Boolean, default: false },
  saveItems: { type: Function, required: true }
});
const emit = defineEmits(['close', 'saved']);
const items = ref([]);
const search = ref('');
const error = ref('');
const confirmSave = ref(false);
const confirmDiscard = ref(false);

function isChanged(item) {
  const original = originalItems.value.get(Number(item.id));
  return original && (item.name !== original.name || item.tag !== (original.tag || '')
    || item.category_id !== String(original.category_id || '')
    || String(item.daily_price_toman) !== String(original.daily_price_toman));
}
const changedItems = computed(() => items.value.filter(isChanged));
const originalItems = ref(new Map());
const filteredItems = computed(() => {
  const query = normalizeTextDigits(search.value).toLowerCase();
  return items.value.filter((item) => !query || [item.name, item.tag, item.category_name]
    .some((value) => normalizeTextDigits(value).toLowerCase().includes(query)));
});

watch(() => props.isOpen, (open) => {
  if (!open) return;
  items.value = props.products.map((product) => ({
    id: product.id, originalName: product.name, name: product.name, tag: product.tag || '',
    category_id: String(product.category_id || ''), category_name: product.category_name,
    daily_price_toman: String(product.daily_price_toman)
  }));
  originalItems.value = new Map(props.products.map((product) => [Number(product.id), { ...product }]));
  search.value = '';
  error.value = '';
  confirmSave.value = false;
  confirmDiscard.value = false;
});

function close() {
  if (props.saving) return;
  if (changedItems.value.length) { confirmDiscard.value = true; return; }
  emit('close');
}

function discard() {
  confirmDiscard.value = false;
  emit('close');
}

function prepareSave() {
  error.value = '';
  if (changedItems.value.length) confirmSave.value = true;
}

async function save() {
  error.value = '';
  const invalid = changedItems.value.find((item) => !item.name.trim()
    || (item.tag.trim() && !/^[A-Za-z0-9 _-]+$/.test(item.tag.trim()))
    || !Number.isInteger(Number(item.daily_price_toman)) || item.daily_price_toman === ''
    || Number(item.daily_price_toman) < 0);
  if (invalid) {
    confirmSave.value = false;
    error.value = `نام، تگ یا قیمت محصول «${invalid.originalName}» معتبر نیست.`;
    return;
  }
  const payload = changedItems.value.map((item) => ({
    id: item.id, name: item.name.trim(), tag: item.tag.trim(),
    category_id: item.category_id || null, daily_price_toman: Number(item.daily_price_toman)
  }));
  const result = await props.saveItems(payload);
  confirmSave.value = false;
  if (!result.success) { error.value = result.message || 'ذخیره محصولات انجام نشد'; return; }
  payload.forEach((item) => originalItems.value.set(Number(item.id), { ...item }));
  emit('saved', payload.length);
}
</script>
