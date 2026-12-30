<template>
  <div class="ops-page ops-report space-y-5" dir="rtl">
    <section class="ops-panel">
      <header class="ops-hero"><span class="ops-eyebrow">گزارش / مالی</span><h1 class="ops-title">گزارش مالی روزانه</h1>
        </header>
      <div class="ops-toolbar"><label class="app-filter-field"><span class="app-filter-label">تاریخ</span><JalaliDatePicker v-model="day" input-class="app-filter-control" /></label></div>
      <div class="ops-content"><p v-if="error" class="mb-3 text-rose-700" role="alert">{{ error }}</p>
      <div v-if="report" class="space-y-6">
        <div class="ops-metrics ops-metrics--finance">
          <div class="ops-metric"><span class="ops-metric__label">فاکتور ساخته‌شده</span><strong class="ops-metric__value">{{ number(report.created_invoice_count) }}</strong></div>
          <div class="ops-metric"><span class="ops-metric__label">صدور تأییدشده در ایتا</span><strong class="ops-metric__value">{{ number(report.invoice_count) }}</strong><small class="ops-metric__note">{{ money(report.invoiced_toman) }}</small></div>
          <div class="ops-metric ops-metric--amber"><span class="ops-metric__label">صادرشده در این روز و اکنون تسویه</span><strong class="ops-metric__value">{{ number(report.settled_issued_invoice_count) }}</strong></div>
          <div class="ops-metric"><span class="ops-metric__label">تسویه ثبت‌شده در این روز</span><strong class="ops-metric__value">{{ number(report.settled_today_invoice_count) }}</strong></div>
          <div class="ops-metric ops-metric--blue"><span class="ops-metric__label">دریافت ثبت‌شده</span><strong class="ops-metric__value">{{ number(report.payment_count) }}</strong><small class="ops-metric__note">{{ money(report.received_toman) }}</small></div>
        </div>
        <div class="ops-section ops-table-wrap"><h3 class="ops-section__head ops-section__title">فاکتورهای با صدور تأییدشده در ایتا</h3><table class="ops-table"><thead><tr><th>شماره</th><th>مشتری</th><th>صادرکننده</th><th>وضعیت فعلی تسویه</th><th>مبلغ</th></tr></thead>
          <tbody><tr v-for="invoice in report.invoices" :key="invoice.id" class="border-b"><td class="p-2">{{ invoice.invoice_number }}</td><td class="p-2">{{ invoice.customer_name }}</td><td class="p-2">{{ invoice.issued_by_name }}</td><td class="p-2">{{ invoice.settlement_status === 'PAID' ? 'تسویه' : invoice.settlement_status === 'PARTIAL' ? 'بخشی' : 'تسویه‌نشده' }}</td><td class="p-2">{{ money(invoice.final_amount_toman) }}</td></tr></tbody></table></div>
        <div class="ops-section ops-table-wrap"><h3 class="ops-section__head ops-section__title">تسویه‌های ثبت‌شده در این روز</h3>
          <p class="mt-1 text-xs text-slate-500">این تاریخچه از زمان فعال‌سازی این قابلیت ثبت می‌شود. تسویهٔ دوباره پس از ابطال، رویداد تازه‌ای است.</p>
          <table class="ops-table"><thead><tr><th>مشتری</th><th>لیست</th><th>تعداد فاکتور</th><th>کل پرداخت تا تسویه</th></tr></thead>
            <tbody><tr v-for="settlement in report.settlements" :key="settlement.id" class="border-b"><td class="p-2">{{ settlement.customer_name }}</td><td class="p-2">{{ settlement.list_number }}</td><td class="p-2">{{ number(settlement.invoice_count) }}</td><td class="p-2">{{ money(settlement.total_paid_toman) }}</td></tr>
              <tr v-if="!report.settlements?.length"><td colspan="4" class="p-4 text-center text-slate-500">تسویه‌ای برای این روز ثبت نشده است.</td></tr></tbody></table>
        </div>
        <div class="ops-section ops-table-wrap"><h3 class="ops-section__head ops-section__title">دریافت‌های ثبت‌شده</h3><table class="ops-table"><thead><tr><th>مشتری</th><th>لیست</th><th>دریافت‌کننده</th><th>روش</th><th>حساب مقصد</th><th>مبلغ</th></tr></thead>
          <tbody><tr v-for="(payment, index) in report.payments" :key="index" class="border-b"><td class="p-2">{{ payment.customer_name }}</td><td class="p-2">{{ payment.list_number || 'پرداخت سراسری' }}</td><td class="p-2">{{ payment.received_by_name }}</td><td class="p-2">{{ methodLabel(payment.payment_method) }}</td><td class="p-2">{{ payment.bank_account_name || 'ثبت نشده' }}</td><td class="p-2">{{ money(payment.amount_toman) }}</td></tr></tbody></table></div>
      </div>
      </div>
    </section>
  </div>
</template>
<script setup>
import { onMounted, ref, watch } from 'vue';

import JalaliDatePicker from '../JalaliDatePicker.vue';
import { getCurrentPersianDate } from '../../utils/dateConverter';
import { reportService } from '../../modules/reports/api/report.service';
import { getApiErrorMessage } from '../../utils/apiError';
import { restoreTableViewState, persistTableViewState } from '../../composables/useTableViewState';
const today = getCurrentPersianDate();
const day = ref(`${today.year}/${String(today.month).padStart(2, '0')}/${String(today.day).padStart(2, '0')}`);
const tableViewFields = { day };
restoreTableViewState('daily-finance', tableViewFields);
persistTableViewState('daily-finance', tableViewFields);
const report = ref(null); const loading = ref(false); const error = ref('');
let requestId = 0;
const number = (value) => Number(value || 0).toLocaleString('fa-IR');
const money = (value) => `${number(value)} تومان`;
const methodLabel = (method) => ({ CASH: 'نقدی', POS: 'کارت‌خوان', CARD_TRANSFER: 'کارت‌به‌کارت', OTHER: 'سایر' }[method] || '—');
async function load() {
  if (!/^\d{4}\/\d{2}\/\d{2}$/.test(day.value)) return;
  const currentRequest = ++requestId;
  loading.value = true; error.value = '';
  try { const data = (await reportService.getDailyFinance(day.value)).data; if (currentRequest === requestId) report.value = data; }
  catch (cause) { if (currentRequest === requestId) error.value = getApiErrorMessage(cause, 'دریافت گزارش انجام نشد'); }
  finally { if (currentRequest === requestId) loading.value = false; }
}
onMounted(load);
watch(day, load);
</script>
