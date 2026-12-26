<template>
  <section class="user-performance-panel space-y-4" :class="{ 'user-performance-panel--profile': profileLayout }"
    :aria-busy="loading">
    <div class="performance-toolbar">
      <div class="performance-heading">
        <span v-if="profileLayout" class="performance-heading__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="h-5 w-5">
            <path d="M5 19v-5m5 5V9m5 10V5m5 14v-8" stroke-linecap="round" />
          </svg>
        </span>
        <h2 class="text-lg font-black text-slate-900">{{ title }}</h2>
        <span v-if="loading && hasCurrentData" class="performance-updating" role="status">
          <svg class="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
            <path class="opacity-75" d="M4 12a8 8 0 0 1 8-8" stroke="currentColor" stroke-width="4" />
          </svg>
          در حال به‌روزرسانی
        </span>
      </div>

      <div class="performance-controls">
        <div class="performance-view-toggle inline-flex shrink-0 rounded-lg border border-slate-200 bg-slate-50 p-1">
          <button v-for="option in viewOptions" :key="option.value" type="button"
            class="rounded-md px-4 py-2 text-sm font-bold transition"
            :class="viewMode === option.value ? 'bg-white text-emerald-800 shadow-sm ring-1 ring-stone-200' : 'text-slate-500 hover:text-emerald-900'"
            @click="viewMode = option.value">{{ option.label }}</button>
        </div>

        <label v-if="viewMode === 'overview'" class="performance-filter-field performance-filter-field--year app-filter-field">
          <span class="app-filter-label">سال آماری</span>
          <CustomSelect v-model="selectedYear" :options="yearOptions" trigger-class="app-filter-control" />
        </label>

        <template v-else>
          <label class="performance-filter-field performance-filter-field--wide app-filter-field"><span
              class="app-filter-label">نوع بازه</span>
            <CustomSelect v-model="filters.mode" :options="modeOptions" trigger-class="app-filter-control" />
          </label>
          <label v-if="filters.mode === 'day'" class="performance-filter-field app-filter-field">
            <span class="app-filter-label">تاریخ</span>
            <JalaliDatePicker v-model="filters.day" input-class="app-filter-control" />
          </label>
          <template v-if="filters.mode === 'month'">
            <label class="performance-filter-field app-filter-field"><span class="app-filter-label">ماه</span>
              <CustomSelect v-model="filters.month" :options="monthOptions" trigger-class="app-filter-control" />
            </label>
            <label class="performance-filter-field app-filter-field"><span class="app-filter-label">سال ماه</span>
              <CustomSelect v-model="filters.monthYear" :options="yearOptions" trigger-class="app-filter-control" />
            </label>
          </template>
          <label v-if="filters.mode === 'year'" class="performance-filter-field app-filter-field"><span
              class="app-filter-label">سال</span>
            <CustomSelect v-model="filters.year" :options="yearFilterOptions" trigger-class="app-filter-control" />
          </label>
          <template v-if="filters.mode === 'range'">
            <label class="performance-filter-field app-filter-field"><span class="app-filter-label">از تاریخ</span>
              <JalaliDatePicker v-model="filters.from" input-class="app-filter-control" />
            </label>
            <label class="performance-filter-field app-filter-field"><span class="app-filter-label">تا تاریخ</span>
              <JalaliDatePicker v-model="filters.to" input-class="app-filter-control" />
            </label>
          </template>
        </template>
      </div>
    </div>

    <p v-if="rangeError" class="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
      {{
        rangeError }}</p>

    <div v-if="hasCurrentData" class="grid" :class="profileLayout ? 'grid-cols-2 gap-2' : 'gap-3 sm:grid-cols-2'">
      <template v-if="profileLayout">
        <article class="performance-summary performance-summary--delivered">
          <div>
            <p class="performance-summary__label">مجموع تحویل‌ها</p>
            <p class="performance-summary__value">{{ formatNumber(performanceTotals.delivered) }}</p>
          </div>
          <span class="performance-summary__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="h-6 w-6">
              <path d="M12 19V5m0 0-5 5m5-5 5 5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </span>
        </article>
        <article class="performance-summary performance-summary--received">
          <div>
            <p class="performance-summary__label">مجموع دریافت‌ها</p>
            <p class="performance-summary__value">{{ formatNumber(performanceTotals.received) }}</p>
          </div>
          <span class="performance-summary__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="h-6 w-6">
              <path d="M12 5v14m0 0 5-5m-5 5-5-5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </span>
        </article>
      </template>
      <template v-else>
        <AppStatCard label="مجموع تحویل‌ها" :value="formatNumber(performanceTotals.delivered)"
          value-class="text-teal-700" meta="در بازه انتخاب‌شده" />
        <AppStatCard label="مجموع دریافت‌ها" :value="formatNumber(performanceTotals.received)"
          value-class="text-emerald-700" meta="در بازه انتخاب‌شده" />
      </template>
    </div>

    <AppDataTable class="performance-table" :column-count="3" :loading="loading && !hasCurrentData"
      :empty="!tableRows.length"
      min-width="100%" loading-message="در حال محاسبه عملکرد..." empty-message="آماری برای این بازه وجود ندارد.">
      <template #head>
        <tr>
          <th>بازه نمایش</th>
          <th>تعداد تحویل</th>
          <th>تعداد دریافت</th>
        </tr>
      </template>
      <tr v-for="row in visibleTableRows" :key="row.key" class="app-table-row">
        <td class="font-black text-slate-800">{{ rowLabel(row) }}</td>
        <td class="text-center font-black text-teal-700">{{ formatNumber(row.delivered) }}</td>
        <td class="text-center font-black text-emerald-700">{{ formatNumber(row.received) }}</td>
      </tr>
    </AppDataTable>
    <button v-if="profileLayout && tableRows.length > 4" type="button" class="performance-more"
      :aria-expanded="showAllRows" @click="showAllRows = !showAllRows">
      {{ showAllRows ? 'نمایش کمتر' : `نمایش همه ردیف‌ها (${formatNumber(tableRows.length)})` }}
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="h-4 w-4" aria-hidden="true"
        :class="{ 'rotate-180': showAllRows }"><path d="m6 9 6 6 6-6" stroke-linecap="round" stroke-linejoin="round" /></svg>
    </button>
    <p v-if="viewMode === 'custom'" class="text-xs leading-6 text-slate-500">با تغییر هر فیلتر، آمار بدون نیاز به دکمه
      به‌روزرسانی می‌شود.</p>
  </section>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { useToast } from 'vue-toastification';
import AppStatCard from '../AppStatCard.vue';
import CustomSelect from '../CustomSelect.vue';
import JalaliDatePicker from '../JalaliDatePicker.vue';
import AppDataTable from '../ui/AppDataTable.vue';
import { formatYear, getCurrentPersianDate, PERSIAN_MONTHS } from '../../utils/dateConverter';
import { getApiErrorMessage } from '../../utils/apiError';

const props = defineProps({
  fetchPerformance: { type: Function, required: true },
  title: { type: String, default: 'آمار تحویل و دریافت من' },
  profileLayout: { type: Boolean, default: false }
});
const toast = useToast();
const today = getCurrentPersianDate();
const todayText = `${today.year}/${String(today.month).padStart(2, '0')}/${String(today.day).padStart(2, '0')}`;
const viewMode = ref('overview');
const showAllRows = ref(false);
const selectedYear = ref(today.year);
const filters = reactive({ mode: 'day', day: todayText, month: today.month, monthYear: today.year, year: today.year, from: todayText, to: todayText });
const loading = ref(false);
const overviewLoaded = ref(false);
const customLoaded = ref(false);
const overviewRows = ref([]);
const customPerformance = ref({ delivered: 0, received: 0 });
const availableYears = ref([String(today.year)]);
let requestSequence = 0;
let timer = null;

const viewOptions = [{ value: 'overview', label: 'نمای کلی' }, { value: 'custom', label: 'فیلتر دلخواه' }];
const modeOptions = [
  { value: 'day', label: 'روز انتخابی' }, { value: 'month', label: 'ماه انتخابی' },
  { value: 'year', label: 'سال انتخابی / همه سال‌ها' }, { value: 'range', label: 'بازه شروع تا پایان' }
];
const monthOptions = PERSIAN_MONTHS.map((label, index) => ({ value: index + 1, label }));
const yearOptions = computed(() => {
  const years = new Set(availableYears.value.map(String));
  for (let year = today.year; year >= today.year - 15; year -= 1) years.add(String(year));
  return [...years].sort((a, b) => Number(b) - Number(a)).map((year) => ({ value: Number(year), label: formatYear(year) }));
});
const yearFilterOptions = computed(() => [{ value: 'all', label: 'همه سال‌ها' }, ...yearOptions.value]);
const rangeError = computed(() => {
  if (viewMode.value !== 'custom' || filters.mode !== 'range') return '';
  if (!filters.from || !filters.to) return 'تاریخ شروع و پایان را انتخاب کنید.';
  return filters.from.replaceAll('/', '-') > filters.to.replaceAll('/', '-') ? 'تاریخ شروع نباید بعد از تاریخ پایان باشد.' : '';
});
const customRequestParams = computed(() => {
  if (filters.mode === 'day') return { from: filters.day, to: filters.day };
  if (filters.mode === 'month') {
    const prefix = `${filters.monthYear}/${String(filters.month).padStart(2, '0')}`;
    return { from: `${prefix}/01`, to: `${prefix}/31` };
  }
  if (filters.mode === 'year') return filters.year === 'all' ? {} : { from: `${filters.year}/01/01`, to: `${filters.year}/12/31` };
  return { from: filters.from, to: filters.to };
});
const activeRequest = computed(() => viewMode.value === 'overview'
  ? { view: 'overview', year: selectedYear.value }
  : customRequestParams.value);
const customLabel = computed(() => {
  if (filters.mode === 'day') return filters.day === todayText ? 'امروز' : filters.day;
  if (filters.mode === 'month') return `${PERSIAN_MONTHS[Number(filters.month) - 1]} ${formatYear(filters.monthYear)}`;
  if (filters.mode === 'year') return filters.year === 'all' ? 'همه سال‌ها' : `سال ${formatYear(filters.year)}`;
  return `${filters.from || '—'} تا ${filters.to || '—'}`;
});
const tableRows = computed(() => viewMode.value === 'overview'
  ? overviewRows.value
  : [{ key: 'custom', label: customLabel.value, ...customPerformance.value }]);
const hasCurrentData = computed(() => viewMode.value === 'overview' ? overviewLoaded.value : customLoaded.value);
const visibleTableRows = computed(() => props.profileLayout && !showAllRows.value ? tableRows.value.slice(0, 4) : tableRows.value);
const performanceTotals = computed(() => {
  if (viewMode.value === 'overview') {
    const yearTotal = tableRows.value.find((row) => row.key === 'year_total');
    if (yearTotal) return { delivered: Number(yearTotal.delivered) || 0, received: Number(yearTotal.received) || 0 };
  }
  return tableRows.value.reduce((totals, row) => ({
  delivered: totals.delivered + (Number(row.delivered) || 0),
  received: totals.received + (Number(row.received) || 0)
  }), { delivered: 0, received: 0 });
});

function rowLabel(row) {
  if (row.label) return row.label;
  if (row.key === 'today') return 'امروز';
  if (row.key === 'yesterday') return 'دیروز';
  if (row.key === 'last_7_days') return '۷ روز اخیر';
  if (row.type === 'month') return `${PERSIAN_MONTHS[Number(row.month) - 1]} ${formatYear(row.year)}`;
  if (row.type === 'year') return `جمع سال ${formatYear(row.year)}`;
  return `${row.from} تا ${row.to}`;
}
async function loadPerformance(sequence) {
  if (rangeError.value) return;
  try {
    const response = await props.fetchPerformance(activeRequest.value);
    if (sequence !== requestSequence) return;
    if (viewMode.value === 'overview') {
      overviewRows.value = response.data.rows || [];
      overviewLoaded.value = true;
    } else {
      customPerformance.value = response.data.performance || { delivered: 0, received: 0 };
      customLoaded.value = true;
    }
    if (response.data.available_years?.length) availableYears.value = response.data.available_years;
  } catch (error) {
    if (sequence === requestSequence) toast.error(getApiErrorMessage(error, 'دریافت آمار عملکرد با خطا مواجه شد'));
  } finally {
    if (sequence === requestSequence) loading.value = false;
  }
}
watch(activeRequest, () => {
  showAllRows.value = false;
  clearTimeout(timer);
  const sequence = ++requestSequence;
  if (rangeError.value) { loading.value = false; return; }
  loading.value = true;
  timer = setTimeout(() => loadPerformance(sequence), 120);
}, { immediate: true, deep: true });
function formatNumber(value) { return Math.round(Number(value) || 0).toLocaleString('fa-IR'); }
</script>

<style scoped>
.performance-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem;
}

.performance-heading {
  width: 100%;
  display: flex;
  align-items: center;
  gap: .75rem;
}
.performance-heading__icon {
  display: grid;
  width: 2.5rem;
  height: 2.5rem;
  flex: 0 0 2.5rem;
  place-items: center;
  border-radius: .65rem;
  background: #e5f6ef;
  color: #0b876a;
}
.performance-updating {
  display: inline-flex;
  align-items: center;
  gap: .35rem;
  color: #64748b;
  font-size: .72rem;
  font-weight: 600;
  white-space: nowrap;
}

.performance-controls {
  display: flex;
  min-width: 0;
  width: 100%;
  flex: 1 1 100%;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: flex-start;
  gap: .75rem;
}

.performance-view-toggle {
  flex: 1 1 14rem;
}

.performance-view-toggle > button {
  flex: 1 1 0;
  white-space: nowrap;
}

.performance-filter-field {
  position: relative;
  display: flex;
  width: 11rem;
  min-width: 10rem;
  flex: 1 1 11rem;
  flex-direction: column;
  padding-top: .4rem;
}

.performance-filter-field > .app-filter-label {
  position: absolute;
  top: 0;
  right: .8rem;
  z-index: 2;
  background: white;
  padding: 0 .35rem;
  color: #475569;
  font-size: .68rem;
  font-weight: 800;
  line-height: .85rem;
}

.performance-filter-field--wide {
  width: 14rem;
  flex-basis: 14rem;
}

.performance-controls :deep(.app-filter-control),
.performance-controls :deep(.jalali-picker__input) {
  height: 2.25rem;
  min-height: 2.25rem;
  font-size: .75rem;
}
.performance-controls :deep(.app-filter-control) { padding-inline: .55rem; }
.performance-controls :deep(.jalali-picker__input) { padding-inline: 1.65rem; }

@media (min-width: 1024px) {
  .performance-controls { flex-wrap: nowrap; gap: .5rem; }
  .performance-filter-field,
  .performance-filter-field--wide { min-width: 0; }
}

.user-performance-panel--profile .performance-toolbar {
  gap: .75rem;
}
.user-performance-panel--profile > * + * { margin-top: .75rem; }
.user-performance-panel--profile .performance-heading {
  width: auto;
  flex: 0 0 auto;
}
.user-performance-panel--profile .performance-heading__icon {
  width: 2rem;
  height: 2rem;
  flex-basis: 2rem;
}
.user-performance-panel--profile .performance-controls {
  width: auto;
  flex: 1 1 30rem;
  align-items: center;
  justify-content: flex-end;
  gap: .5rem;
}
.user-performance-panel--profile .performance-view-toggle {
  flex: 0 1 auto;
  border-color: #dce5df;
  background: #f4f8f5;
}
.user-performance-panel--profile .performance-view-toggle > button {
  min-height: 2.25rem;
  padding-block: .35rem;
  padding-inline: .75rem;
}
.user-performance-panel--profile .performance-filter-field--year {
  margin-inline-start: auto;
  flex: 0 1 10rem;
}
.user-performance-panel--profile .performance-filter-field { padding-top: .25rem; }
.performance-summary {
  display: flex;
  min-width: 0;
  min-height: 5.5rem;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  border: 1px solid;
  border-radius: .75rem;
  padding: .8rem 1rem;
}
.performance-summary--delivered {
  border-color: #d2ebdb;
  background: linear-gradient(110deg, #f3fbf4, #e6f7e9);
  color: #146b4e;
}
.performance-summary--received {
  border-color: #d5ebe7;
  background: linear-gradient(110deg, #f5fbf9, #e8f7f3);
  color: #0f766e;
}
.performance-summary__label { font-size: .82rem; font-weight: 800; }
.performance-summary__value { margin-top: .2rem; font-size: 1.5rem; line-height: 1.2; font-weight: 950; }
.performance-summary__icon {
  display: grid;
  width: 2.5rem;
  height: 2.5rem;
  flex: 0 0 2.5rem;
  place-items: center;
  border-radius: .75rem;
  background: rgb(255 255 255 / .65);
}

@media (max-width: 639px) {
  .performance-toolbar {
    gap: .75rem;
  }

  .performance-controls {
    flex-direction: column;
    align-items: stretch;
  }

  .performance-view-toggle,
  .performance-filter-field,
  .performance-filter-field--wide {
    width: 100%;
    min-width: 0;
    flex: 0 0 auto;
  }

  .performance-view-toggle > button {
    min-width: 0;
    padding-inline: .65rem;
  }
  .user-performance-panel--profile .performance-view-toggle,
  .user-performance-panel--profile .performance-filter-field--year {
    width: 100%;
    flex: 0 0 auto;
    margin-inline-start: 0;
  }
  .user-performance-panel--profile .performance-heading,
  .user-performance-panel--profile .performance-controls { width: 100%; }
  .performance-summary { min-height: 4.5rem; padding: .65rem .75rem; }
  .performance-summary__icon { display: none; }
  .performance-summary__label { font-size: .72rem; }
  .performance-summary__value { font-size: 1.25rem; }
}

.performance-table :deep(.app-table) {
  width: 100%;
  table-layout: fixed;
}

.performance-table :deep(.app-table-wrapper) {
  overflow-x: hidden;
}

.performance-table :deep(th),
.performance-table :deep(td) {
  width: 33.333%;
}
.user-performance-panel--profile .performance-table :deep(.app-table-wrapper) {
  border: 1px solid #dfe8e1;
  border-radius: .75rem;
}
.user-performance-panel--profile .performance-table :deep(.app-table) {
  border: 0;
}
.user-performance-panel--profile .performance-table :deep(th) {
  border: 0;
  border-bottom: 1px solid #dfe8e1;
  background: #f0f7f2;
  color: #355348;
  padding-block: .55rem;
}
.user-performance-panel--profile .performance-table :deep(td) {
  height: 40px;
  border: 0;
  border-bottom: 1px solid #edf1ed;
  padding-block: .5rem;
}
.user-performance-panel--profile .performance-table :deep(tbody tr:last-child td) {
  border-bottom: 0;
}
.performance-more {
  display: inline-flex;
  min-height: 2.25rem;
  align-items: center;
  gap: .35rem;
  border-radius: .5rem;
  padding: .25rem .5rem;
  color: #0f766e;
  font-size: .8rem;
  font-weight: 800;
}
.performance-more:hover { background: #ecfdf5; }
.performance-more:focus-visible { outline: 2px solid #0f766e; outline-offset: 2px; }
</style>
