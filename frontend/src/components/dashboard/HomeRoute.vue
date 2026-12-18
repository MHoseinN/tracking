<template>
  <div class="space-y-6">
    <AppRouteHeader>
      <label class="app-filter-field w-full">
        <span class="app-filter-label">سال آماری</span>
        <CustomSelect v-model="selectedYear" :options="yearOptions" trigger-class="app-filter-control" />
      </label>
    </AppRouteHeader>

    <AppContentState v-if="loading" loading message="در حال بارگذاری نمای کلی سیستم..."
      surface-class="border-0 bg-transparent py-24 shadow-none" />

    <template v-else>
      <p v-if="errorMessage" class="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{{
        errorMessage }}</p>

      <AppFinancialOverview primary-label="مبلغ دریافت‌شده" :primary-value="formatCurrency(summary.total_paid_toman)"
        :primary-percent="paidPercent" primary-percent-label="دریافت‌شده" danger-label="مانده قابل دریافت"
        :danger-value="formatCurrency(summary.outstanding_toman)" :danger-percent="outstandingPercent"
        danger-percent-label="در انتظار" :items="homeOverviewItems" status-title="وضعیت وصول درآمد"
        :status-items="settlementStatusItems" />

      <HomeMonthlyCharts :year="selectedYear" :period-rows="report.period_rows || []" />

      <section class="grid gap-4 md:grid-cols-3">
        <AppStatCard label="تعداد مشتریان" :value="formatNumber(dashboard.customer_count)" value-class="text-sky-600" />
        <AppStatCard label="تعداد محصولات" :value="formatNumber(dashboard.product_count)"
          value-class="text-amber-600" />
        <AppStatCard label="تعداد دسته‌بندی‌ها" :value="formatNumber(dashboard.category_count)"
          value-class="text-indigo-600" />
      </section>

      <section class="grid gap-6 2xl:grid-cols-2">
        <AppTablePanel>
          <template #header>
            <div class="flex w-full flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-2">
                <h2 class="text-lg font-black text-slate-900">آخرین لیست‌ها</h2>
                <span class="app-table-panel__count">{{ formatNumber(recentLists.length) }} ردیف</span>
              </div>
              <AppButton size="sm" variant="secondary" @click="router.push('/lists')">مشاهده همه لیست‌ها</AppButton>
            </div>
          </template>

          <AppDataTable class="home-table" :column-count="6" :empty="!recentLists.length" min-width="100%"
            empty-message="هنوز لیستی ثبت نشده است.">
            <template #head>
              <tr>
                <th>شماره لیست</th>
                <th>مشتری</th>
                <th>تاریخ تحویل</th>
                <th>وضعیت لیست</th>
                <th>مبلغ فاکتور</th>
                <th>جزئیات</th>
              </tr>
            </template>
            <tr v-for="list in recentLists" :key="list.id" class="app-table-row">
              <td class="font-black">{{ displayListNumber(list) }}</td>
              <td class="font-bold text-slate-900">{{ list.customer_name }}</td>
              <td>{{ formatDate(list.delivered_at || list.created_at) }}</td>
              <td>
                <AppStatusBadge group="list" :status="list.status" />
              </td>
              <td class="font-black">{{ hasInvoice(list) ? formatCurrency(list.invoice_total_toman) : '—' }}</td>
              <td>
                <AppIconButton label="مشاهده جزئیات لیست" size="sm" @click="router.push(`/lists/${list.id}`)">
                  <svg class="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                    <circle cx="5" cy="12" r="1.7" />
                    <circle cx="12" cy="12" r="1.7" />
                    <circle cx="19" cy="12" r="1.7" />
                  </svg>
                </AppIconButton>
              </td>
            </tr>
          </AppDataTable>
        </AppTablePanel>

        <AppTablePanel>
          <template #header>
            <div class="flex w-full flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-2">
                <h2 class="text-lg font-black text-slate-900">آخرین تسویه‌ها و پرداخت‌ها</h2>
                <span class="app-table-panel__count">{{ formatNumber(recentPayments.length) }} ردیف</span>
              </div>
              <AppButton size="sm" variant="secondary" @click="router.push('/lists')">پیگیری در لیست‌ها</AppButton>
            </div>
          </template>
          <AppDataTable class="home-table" :column-count="5" :empty="!recentPayments.length" min-width="100%"
            empty-message="هنوز پرداختی ثبت نشده است.">
            <template #head>
              <tr>
                <th>مشتری</th>
                <th>شماره لیست</th>
                <th>تاریخ پرداخت</th>
                <th>مبلغ</th>
                <th>وضعیت تسویه</th>
              </tr>
            </template>
            <tr v-for="payment in recentPayments" :key="payment.id" class="app-table-row cursor-pointer"
              @click="router.push(`/lists/${payment.delivery_list_id}`)">
              <td class="font-bold text-slate-900">{{ payment.customer_name }}</td>
              <td class="font-black">{{ payment.list_number || `سابقه ${formatNumber(payment.delivery_list_id)}` }}</td>
              <td>{{ formatDateTime(payment.paid_at) }}</td>
              <td class="font-black text-emerald-700">{{ formatCurrency(payment.amount_toman) }}</td>
              <td>
                <AppStatusBadge group="settlement" :status="payment.settlement_status" />
              </td>
            </tr>
          </AppDataTable>
        </AppTablePanel>
      </section>

    </template>
  </div>

</template>

<script setup>
import AppRouteHeader from '../ui/AppRouteHeader.vue';
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import AppContentState from '../AppContentState.vue';
import AppFinancialOverview from '../AppFinancialOverview.vue';
import HomeMonthlyCharts from './HomeMonthlyCharts.vue';
import AppStatCard from '../AppStatCard.vue';
import CustomSelect from '../CustomSelect.vue';
import AppButton from '../ui/AppButton.vue';
import AppDataTable from '../ui/AppDataTable.vue';
import AppIconButton from '../ui/AppIconButton.vue';
import AppStatusBadge from '../ui/AppStatusBadge.vue';
import AppTablePanel from '../ui/AppTablePanel.vue';
import { reportService } from '../../modules/reports/api/report.service';
import { useInvoiceStore } from '../../stores/invoiceStore';
import { getApiErrorMessage } from '../../utils/apiError';
import { formatYear, toPersianDate } from '../../utils/dateConverter';

const router = useRouter();
const invoiceStore = useInvoiceStore();
const loading = ref(true);
const errorMessage = ref('');
const selectedYear = ref(currentPersianYear());
const report = ref({ summary: {}, operational: { list_status: {} }, dashboard: {} });
const summary = computed(() => report.value.summary || {});
const dashboard = computed(() => report.value.dashboard || {});
const recentLists = computed(() => dashboard.value.recent_lists || []);
const recentPayments = computed(() => dashboard.value.recent_payments || []);
const bestCustomer = computed(() => report.value.top_customers?.[0] || null);
const yearOptions = computed(() => {
  const years = new Set((report.value.available_years || []).map(String));
  years.add(String(selectedYear.value));
  return [...years].sort((a, b) => Number(b) - Number(a))
    .map((year) => ({ label: `سال ${formatYear(year)}`, value: year }));
});
const openListCount = computed(() => Number(report.value.operational?.list_status?.REMAINING || 0)
  + Number(report.value.operational?.list_status?.NEEDS_FOLLOW_UP || 0));
const invoicedTotal = computed(() => Number(summary.value.total_invoiced_toman) || 0);
const paidPercent = computed(() => invoicedTotal.value > 0
  ? Math.min(100, Math.round((Number(summary.value.total_paid_toman || 0) / invoicedTotal.value) * 100)) : 0);
const outstandingPercent = computed(() => invoicedTotal.value > 0
  ? Math.min(100, Math.round((Number(summary.value.outstanding_toman || 0) / invoicedTotal.value) * 100)) : 0);
const homeOverviewItems = computed(() => [
  { label: 'جمع فاکتورها', value: formatCurrency(summary.value.total_invoiced_toman), tone: 'blue', icon: 'invoice' },
  { label: 'بهترین مشتری', value: bestCustomer.value?.customer_name || '—', tone: 'amber', icon: 'crown', meta: `${formatNumber(openListCount.value)} مورد نیازمند پیگیری` }
]);
const settlementStatusItems = computed(() => [
  { label: 'دریافت‌شده', value: `${formatNumber(paidPercent.value)}٪`, percent: paidPercent.value, tone: 'success' },
  { label: 'در انتظار', value: `${formatNumber(outstandingPercent.value)}٪`, percent: outstandingPercent.value, tone: 'danger' }
]);

onMounted(async () => {
  await Promise.all([loadDashboard(), invoiceStore.fetchCustomers().catch(() => undefined)]);
});
async function loadDashboard() {
  loading.value = true; errorMessage.value = '';
  try {
    report.value = (await reportService.getOverview({ persian_year: selectedYear.value })).data;
  }
  catch (error) { errorMessage.value = getApiErrorMessage(error, 'دریافت اطلاعات داشبورد با خطا مواجه شد'); }
  finally { loading.value = false; }
}
function currentPersianYear() {
  const part = new Intl.DateTimeFormat('en-u-ca-persian', { year: 'numeric', timeZone: 'Asia/Tehran' })
    .formatToParts(new Date()).find((entry) => entry.type === 'year');
  return part?.value || String(new Date().getFullYear() - 621);
}
function hasInvoice(list) { return ['PARTIALLY_ISSUED', 'ISSUED'].includes(list.invoice_status); }
function displayListNumber(list) { return list.list_number || (list.status === 'DRAFT' ? `پیش‌نویس ${formatNumber(list.id)}` : `سابقه ${formatNumber(list.id)}`); }
function formatNumber(value) { return Math.round(Number(value) || 0).toLocaleString('fa-IR'); }
function formatCurrency(value) { return `${formatNumber(value)} تومان`; }
function formatDate(value) { return value ? toPersianDate(String(value).slice(0, 10)) : '—'; }
function formatDateTime(value) { return value ? `${formatDate(value)} - ${String(value).slice(11, 16)}` : '—'; }
watch(selectedYear, loadDashboard);
</script>

<style scoped>
.home-table :deep(.app-table) {
  width: 100%;
  table-layout: fixed;
}

.home-table :deep(th),
.home-table :deep(td) {
  padding: .7rem .5rem;
  text-align: center;
  vertical-align: middle;
}

.home-table :deep(.app-status-badge) {
  white-space: normal;
  justify-content: center;
}

@media (max-width: 767px) {

  .home-table :deep(th:nth-child(3)),
  .home-table :deep(td:nth-child(3)) {
    display: none;
  }
}
</style>
