<template>
  <div class="statistics-page">
    <AppRouteHeader>
      <label class="app-filter-field statistics-page__year">
        <span class="app-filter-label">سال آماری</span>
        <CustomSelect v-model="selectedYear" :options="yearOptions" trigger-class="app-filter-control" />
      </label>
    </AppRouteHeader>

    <AppContentState v-if="loading" loading message="در حال دریافت آمار..."
      surface-class="border-0 bg-transparent py-24 shadow-none" />
    <template v-else>
      <p v-if="errorMessage" class="statistics-page__error" role="alert">{{ errorMessage }}</p>

      <section class="statistics-page__totals" aria-label="خلاصه سال">
        <article class="statistics-page__total">
          <span>لیست‌های ثبت‌شده</span><strong>{{ formatNumber(summary.list_count) }}</strong>
        </article>
        <article class="statistics-page__total">
          <span>فاکتورهای صادرشده</span><strong>{{ formatNumber(summary.invoice_count) }}</strong>
        </article>
        <article class="statistics-page__total statistics-page__total--money">
          <span>مبلغ کل فاکتورها</span><strong>{{ formatMoney(summary.total_invoiced_toman) }}</strong>
        </article>
      </section>

      <div class="statistics-page__charts">
        <section class="statistics-chart" aria-label="تعداد ماهانه لیست‌ها و فاکتورها">
          <div class="statistics-chart__heading">
            <div><span class="statistics-chart__eyebrow">روند ماهانه</span><h2>تعداد لیست و فاکتور</h2></div>
            <div class="statistics-chart__legend"><span><i class="is-list"></i>لیست</span><span><i class="is-invoice"></i>فاکتور</span></div>
          </div>
          <div class="statistics-chart__plot statistics-chart__plot--volume">
            <button v-for="row in monthlyRows" :key="row.period" type="button" class="statistics-chart__month"
              :class="{ 'is-active': selectedMonth === row.month }" :aria-pressed="selectedMonth === row.month"
              :aria-label="`${row.label}: ${formatNumber(row.list_count)} لیست و ${formatNumber(row.invoice_count)} فاکتور`"
              @click="selectedMonth = row.month">
              <span class="statistics-chart__bars">
                <i class="statistics-chart__bar statistics-chart__bar--list" :style="{ height: barHeight(row.list_count, maxVolume) }"></i>
                <i class="statistics-chart__bar statistics-chart__bar--invoice" :style="{ height: barHeight(row.invoice_count, maxVolume) }"></i>
              </span>
              <span class="statistics-chart__month-name">{{ row.label }}</span>
            </button>
          </div>
          <div class="statistics-chart__detail">
            <strong>{{ selectedRow.label }}</strong>
            <span>{{ formatNumber(selectedRow.list_count) }} لیست</span>
            <span>{{ formatNumber(selectedRow.invoice_count) }} فاکتور</span>
          </div>
        </section>

        <section class="statistics-chart statistics-chart--revenue" aria-label="مبلغ ماهانه فاکتورها">
          <div class="statistics-chart__heading">
            <div><span class="statistics-chart__eyebrow">روند مالی</span><h2>مبلغ فاکتورها در ماه</h2></div>
            <span class="statistics-chart__unit">تومان</span>
          </div>
          <div class="statistics-chart__plot statistics-chart__plot--revenue">
            <button v-for="row in monthlyRows" :key="row.period" type="button" class="statistics-chart__month"
              :class="{ 'is-active': selectedMonth === row.month }" :aria-pressed="selectedMonth === row.month"
              :aria-label="`${row.label}: ${formatMoney(row.total_invoiced_toman)}`"
              @click="selectedMonth = row.month">
              <span class="statistics-chart__bars">
                <i class="statistics-chart__bar statistics-chart__bar--money" :style="{ height: barHeight(row.total_invoiced_toman, maxRevenue) }"></i>
              </span>
              <span class="statistics-chart__month-name">{{ row.label }}</span>
            </button>
          </div>
          <div class="statistics-chart__detail statistics-chart__detail--money">
            <strong>{{ selectedRow.label }}</strong>
            <span>{{ formatMoney(selectedRow.total_invoiced_toman) }}</span>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import AppContentState from '../AppContentState.vue';
import CustomSelect from '../CustomSelect.vue';
import AppRouteHeader from '../ui/AppRouteHeader.vue';
import { reportService } from '../../modules/reports/api/report.service';
import { getApiErrorMessage } from '../../utils/apiError';
import { formatYear, PERSIAN_MONTHS } from '../../utils/dateConverter';

const currentYear = new Intl.DateTimeFormat('en-u-ca-persian', { year: 'numeric', timeZone: 'Asia/Tehran' })
  .formatToParts(new Date()).find((part) => part.type === 'year')?.value || '';
const selectedYear = ref(currentYear);
const selectedMonth = ref(1);
const loading = ref(true);
const errorMessage = ref('');
const report = ref({ summary: {}, period_rows: [], available_years: [] });
const summary = computed(() => report.value.summary || {});
const yearOptions = computed(() => {
  const years = new Set([selectedYear.value, ...(report.value.available_years || []).map(String)]);
  return [...years].filter(Boolean).sort((a, b) => Number(b) - Number(a))
    .map((year) => ({ label: `سال ${formatYear(year)}`, value: year }));
});
const monthlyRows = computed(() => {
  const byPeriod = new Map((report.value.period_rows || []).map((row) => [row.period, row]));
  return PERSIAN_MONTHS.map((label, index) => {
    const month = index + 1;
    const period = `${selectedYear.value}-${String(month).padStart(2, '0')}`;
    const row = byPeriod.get(period) || {};
    return {
      period, month, label,
      list_count: Number(row.list_count) || 0,
      invoice_count: Number(row.invoice_count) || 0,
      total_invoiced_toman: Number(row.total_invoiced_toman) || 0
    };
  });
});
const maxVolume = computed(() => Math.max(1, ...monthlyRows.value.flatMap((row) => [row.list_count, row.invoice_count])));
const maxRevenue = computed(() => Math.max(1, ...monthlyRows.value.map((row) => row.total_invoiced_toman)));
const selectedRow = computed(() => monthlyRows.value[selectedMonth.value - 1] || monthlyRows.value[0]);

function formatNumber(value) { return Math.round(Number(value) || 0).toLocaleString('fa-IR'); }
function formatMoney(value) { return `${formatNumber(value)} تومان`; }
function barHeight(value, max) { return value > 0 ? `${Math.max(3, (value / max) * 100)}%` : '0%'; }
async function loadReport() {
  loading.value = true;
  errorMessage.value = '';
  try { report.value = (await reportService.getOverview({ persian_year: selectedYear.value })).data; }
  catch (error) { errorMessage.value = getApiErrorMessage(error, 'دریافت آمار با خطا مواجه شد'); }
  finally { loading.value = false; }
}
onMounted(loadReport);
watch(selectedYear, () => { selectedMonth.value = 1; loadReport(); });
</script>

<style scoped>
.statistics-page { display: grid; gap: 1.25rem; }
.statistics-page__year { width: min(15rem, 100%); }
.statistics-page__error { border: 1px solid #fecdd3; border-radius: .65rem; background: #fff1f2; padding: 1rem; color: #be123c; }
.statistics-page__totals { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; }
.statistics-page__total { display: flex; min-width: 0; min-height: 7rem; flex-direction: column; justify-content: center; gap: .55rem; border: 1px solid #dfe6e3; border-radius: .85rem; background: white; padding: 1.15rem; box-shadow: 0 5px 16px rgb(15 23 42 / .055); }
.statistics-page__total span { color: #64748b; font-size: .82rem; font-weight: 700; }
.statistics-page__total strong { color: #064e3b; font-size: clamp(1.3rem, 2vw, 1.85rem); font-weight: 900; overflow-wrap: anywhere; }
.statistics-page__total--money { background: linear-gradient(135deg, #11816e, #00614e); }
.statistics-page__total--money span, .statistics-page__total--money strong { color: white; }
.statistics-page__charts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.statistics-chart { min-width: 0; overflow: hidden; border: 1px solid #dfe6e3; border-radius: .85rem; background: white; box-shadow: 0 5px 16px rgb(15 23 42 / .055); }
.statistics-chart__heading { display: flex; min-height: 6rem; align-items: center; justify-content: space-between; gap: .75rem; padding: 1.15rem 1.25rem; }
.statistics-chart__eyebrow { color: #0f766e; font-size: .7rem; font-weight: 800; }
.statistics-chart h2 { margin-top: .2rem; color: #173f34; font-size: 1.05rem; font-weight: 900; }
.statistics-chart__legend { display: flex; flex-wrap: wrap; gap: .7rem; color: #64748b; font-size: .7rem; font-weight: 800; }
.statistics-chart__legend span { display: flex; align-items: center; gap: .3rem; }
.statistics-chart__legend i { width: .55rem; height: .55rem; border-radius: 50%; }
.statistics-chart__legend .is-list { background: #0f766e; }
.statistics-chart__legend .is-invoice { background: #38bdf8; }
.statistics-chart__unit { border-radius: 99px; background: #ecfdf5; padding: .3rem .6rem; color: #047857; font-size: .7rem; font-weight: 800; }
.statistics-chart__plot { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: .2rem; min-height: 15rem; margin: 0 1rem; padding-top: .5rem; border-bottom: 1px solid #cbd5e1; background: repeating-linear-gradient(to top, transparent 0, transparent calc(25% - 1px), #e9eef0 calc(25% - 1px), #e9eef0 25%); }
.statistics-chart__month { display: flex; min-width: 0; flex-direction: column; align-items: stretch; justify-content: flex-end; gap: .4rem; border-radius: .4rem .4rem 0 0; padding: .2rem; }
.statistics-chart__month:hover, .statistics-chart__month.is-active { background: #ecfdf5a8; }
.statistics-chart__bars { display: flex; height: 11.5rem; align-items: flex-end; justify-content: center; gap: 2px; }
.statistics-chart__bar { display: block; min-width: 0; width: 35%; border-radius: .3rem .3rem 0 0; transition: height .25s ease, filter .2s ease; }
.statistics-chart__month:hover .statistics-chart__bar { filter: brightness(.9); }
.statistics-chart__bar--list { background: linear-gradient(#1aa68a, #0f766e); }
.statistics-chart__bar--invoice { background: linear-gradient(#7dd3fc, #38bdf8); }
.statistics-chart__bar--money { width: 62%; background: linear-gradient(#43d9a8, #047857); }
.statistics-chart__month-name { color: #64748b; font-size: .61rem; font-weight: 800; white-space: nowrap; }
.statistics-chart__month.is-active .statistics-chart__month-name { color: #064e3b; }
.statistics-chart__detail { display: flex; min-height: 3.2rem; flex-wrap: wrap; align-items: center; gap: .4rem .85rem; margin-top: .65rem; border-top: 1px solid #e8eee9; background: #f8faf7; padding: .7rem 1.25rem; color: #475569; font-size: .78rem; font-weight: 800; }
.statistics-chart__detail strong { color: #064e3b; }
.statistics-chart__detail--money span { color: #047857; font-size: .9rem; font-weight: 900; }
@media (max-width: 1250px) { .statistics-page__charts { grid-template-columns: 1fr; } }
@media (max-width: 700px) { .statistics-page__totals { grid-template-columns: 1fr 1fr; } .statistics-page__total--money { grid-column: 1 / -1; } .statistics-chart__plot { grid-template-columns: repeat(6, minmax(0, 1fr)); row-gap: 1rem; background: none; } .statistics-chart__bars { height: 7rem; } .statistics-chart__month { border-bottom: 1px solid #e8eee9; } .statistics-chart__month-name { font-size: .7rem; } }
</style>
