<template>
  <div class="ops-page space-y-5" dir="rtl">

    <section class="ops-panel">
      <header class="ops-hero"><span class="ops-eyebrow">گزارش / انبار</span>
        <h1 class="ops-title">عملکرد محصولات</h1>

      </header>
      <div class="ops-toolbar">
        <label class="app-filter-field"><span class="app-filter-label">از تاریخ تحویل</span><JalaliDatePicker v-model="from" input-class="app-filter-control" /></label>
        <label class="app-filter-field"><span class="app-filter-label">تا تاریخ تحویل</span><JalaliDatePicker v-model="to" input-class="app-filter-control" /></label>
        <label class="app-filter-field"><span class="app-filter-label">مرتب‌سازی</span><select v-model="sortBy" class="app-filter-control"><option value="afish_desc">بیشترین آفیش</option><option value="afish_asc">کمترین آفیش</option><option value="quantity_desc">بیشترین تعداد تحویل</option><option value="quantity_asc">کمترین تعداد تحویل</option><option value="revenue_desc">بیشترین درآمد</option><option value="revenue_asc">کمترین درآمد</option></select></label>
      </div>
      <p class="report-method-note">آفیش نهایی هر قلم برابر تعداد برگشتی × روزهای محاسبه‌شده است. ارزش اجاره از آفیش × قیمت روزانه محصول محاسبه می‌شود.</p>
      <div class="ops-content">
        <p v-if="error" class="mb-4 text-rose-700" role="alert">{{ error }}</p>
        <div class="ops-metrics">
          <div class="ops-metric"><span class="ops-metric__label">محصولات فعال در بازه</span><strong class="ops-metric__value">{{ number(rows.length) }}</strong></div>
          <div class="ops-metric ops-metric--amber"><span class="ops-metric__label">جمع اقلام تحویل‌شده</span><strong class="ops-metric__value">{{ number(totalQuantity) }}</strong></div>
          <div class="ops-metric"><span class="ops-metric__label">جمع آفیش نهایی</span><strong class="ops-metric__value">{{ number(totalAfish) }}</strong></div>
          <div class="ops-metric ops-metric--blue"><span class="ops-metric__label">ارزش اجاره محاسبه‌شده</span><strong class="ops-metric__value">{{ number(totalRevenue) }} تومان</strong></div>
        </div>
        <section class="ops-section"><div class="ops-section__head"><h3 class="ops-section__title">عملکرد محصولات</h3><span class="ops-pill">{{ number(rows.length) }} محصول</span></div>
          <div class="ops-table-wrap"><table class="ops-table"><thead><tr><th>رتبه</th><th>محصول و لیست‌ها</th><th>تعداد تحویل</th><th>آفیش نهایی (تعداد × روز)</th><th>ارزش اجاره</th></tr></thead>
            <tbody><tr v-for="(row, index) in sortedRows" :key="row.product_id || index"><td>{{ number(index + 1) }}</td>
              <td><details class="product-report-details"><summary class="font-bold">{{ row.name }} <small>جزئیات {{ number(row.lists?.length) }} لیست</small></summary>
                <div v-for="item in row.lists" :key="item.list_id" class="product-report-list"><span>لیست {{ item.list_number || item.list_id }}</span><span>{{ number(item.delivered_quantity) }} عدد تحویل</span><span>{{ number(item.returned_quantity) }} عدد برگشت</span><span>{{ number(item.afish_count) }} آفیش</span><span>{{ number(item.revenue_toman) }} تومان</span></div>
              </details></td><td>{{ number(row.delivered_quantity) }}</td><td><strong>{{ number(row.afish_count) }}</strong></td>
              <td>{{ number(row.revenue_toman) }} تومان</td></tr></tbody></table>
            <p v-if="!rows.length && !loading" class="ops-empty">موردی در بازه انتخابی پیدا نشد.</p></div>
        </section>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';

import JalaliDatePicker from '../JalaliDatePicker.vue';
import { getCurrentPersianDate } from '../../utils/dateConverter';
import { reportService } from '../../modules/reports/api/report.service';
import { getApiErrorMessage } from '../../utils/apiError';
import { restoreTableViewState, persistTableViewState } from '../../composables/useTableViewState';

const today = getCurrentPersianDate();
const from = ref(`${today.year}/${String(today.month).padStart(2, '0')}/01`);
const to = ref(`${today.year}/${String(today.month).padStart(2, '0')}/${String(today.day).padStart(2, '0')}`);
const rows = ref([]);
const sortBy = ref('afish_desc');
const tableViewFields = { from, to, sortBy };
restoreTableViewState('product-report', tableViewFields);
persistTableViewState('product-report', tableViewFields);
const totalQuantity = computed(() => rows.value.reduce((sum, row) => sum + Number(row.delivered_quantity || 0), 0));
const totalAfish = computed(() => rows.value.reduce((sum, row) => sum + Number(row.afish_count || 0), 0));
const totalRevenue = computed(() => rows.value.reduce((sum, row) => sum + Number(row.revenue_toman || 0), 0));
const sortedRows = computed(() => [...rows.value].sort((a, b) => {
  const [field, direction] = sortBy.value.split('_');
  const key = field === 'afish' ? 'afish_count' : field === 'quantity' ? 'delivered_quantity' : 'revenue_toman';
  const difference = Number(a[key] || 0) - Number(b[key] || 0);
  return direction === 'asc' ? difference : -difference;
}));
const loading = ref(false);
const error = ref('');
let requestId = 0;
const number = (value) => Number(value || 0).toLocaleString('fa-IR');
async function load() {
  if (!/^\d{4}\/\d{2}\/\d{2}$/.test(from.value) || !/^\d{4}\/\d{2}\/\d{2}$/.test(to.value)) return;
  const currentRequest = ++requestId;
  loading.value = true;
  error.value = '';
  try { const data = (await reportService.getProducts({ from: from.value, to: to.value })).data.rows || []; if (currentRequest === requestId) rows.value = data; }
  catch (cause) { if (currentRequest === requestId) error.value = getApiErrorMessage(cause, 'دریافت گزارش انجام نشد'); }
  finally { if (currentRequest === requestId) loading.value = false; }
}
onMounted(load);
watch([from, to], load);
</script>

<style scoped>
.product-report-details summary { cursor: pointer; color: #0c584d; }
.product-report-details summary small { margin-inline-start: .45rem; color: #64748b; font-size: .73rem; font-weight: 400; }
.product-report-list { display: flex; flex-wrap: wrap; gap: .3rem 1rem; padding: .5rem .7rem; border-bottom: 1px solid #e3ebe6; color: #496458; font-size: .8rem; }
.product-report-list:first-of-type { margin-top: .5rem; border-top: 1px solid #e3ebe6; }
</style>
