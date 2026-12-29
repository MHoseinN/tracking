<template>
  <Teleport to="body">
    <div v-if="isOpen" class="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:p-6" @click.self="emit('close')">
      <div class="ops-dialog flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-[28px] border border-white/70 bg-[#f7faf9] shadow-[0_32px_90px_-22px_rgba(13,50,45,0.6)]">
        <header class="relative flex items-center justify-between overflow-hidden bg-gradient-to-l from-[#0b6358] via-[#14786a] to-[#214b5b] px-5 py-5 text-white sm:px-7">
          <div class="absolute -left-8 -top-20 h-48 w-48 rounded-full border border-white/15"></div>
          <div class="relative flex items-center gap-4">
            <span class="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 text-2xl shadow-inner">◈</span>
            <div>
              <p class="text-[11px] font-bold tracking-widest text-emerald-100">مدیریت مالی لیست</p>
              <h2 class="mt-1 text-xl font-black">پرداخت و تسویه</h2>
              <p class="mt-1 text-xs text-white/85">لیست {{ summary?.list?.list_number }} · {{ summary?.list?.customer_name_snapshot }}<span v-if="selectedInvoice"> · فاکتور {{ selectedInvoice.invoice_number }}</span></p>
            </div>
          </div>
          <button type="button" class="relative rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/20" :disabled="saving" @click="emit('close')">بستن</button>
        </header>

        <div class="space-y-5 overflow-y-auto p-4 sm:p-6">
          <div class="grid gap-3 sm:grid-cols-3">
            <div class="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"><p class="text-xs font-bold text-slate-500">مبلغ قابل پرداخت</p><p class="mt-2 text-lg font-black text-slate-900">{{ formatCurrency(summary?.payable_total_toman) }}</p></div>
            <div class="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm"><p class="text-xs font-bold text-emerald-700">پرداخت‌شده</p><p class="mt-2 text-lg font-black text-emerald-800">{{ formatCurrency(summary?.total_paid_toman) }}</p></div>
            <div class="rounded-2xl border border-amber-100 bg-white p-4 shadow-sm"><p class="text-xs font-bold text-amber-700">مانده</p><p class="mt-2 text-lg font-black text-amber-800">{{ formatCurrency(summary?.balance_toman) }}</p></div>
          </div>
          <section class="overflow-hidden rounded-3xl border border-emerald-100 bg-white shadow-sm">
            <h3 class="border-b border-slate-100 px-5 py-4 text-sm font-black text-[#204b44]">فاکتورهای این لیست</h3>
            <div class="overflow-x-auto">
              <table class="w-full min-w-[600px] text-sm">
                <thead class="bg-emerald-50/70"><tr><th v-for="heading in ['شماره فاکتور','نوع','تاریخ صدور','مبلغ نهایی','وضعیت تسویه']" :key="heading" class="px-4 py-3 text-right text-xs font-black text-emerald-900">{{ heading }}</th></tr></thead>
                <tbody>
                  <tr v-if="!summary?.invoices?.length"><td colspan="5" class="border-t px-3 py-4 text-center text-slate-500">هنوز فاکتوری برای این لیست صادر نشده است.</td></tr>
                  <tr v-for="invoice in summary?.invoices" :key="invoice.id" class="border-t border-slate-100" :class="selectedInvoice?.id === invoice.id ? 'bg-emerald-50/60' : ''">
                    <td class="px-3 py-2 font-bold text-indigo-700">{{ invoice.invoice_number }}</td>
                    <td class="px-3 py-2">{{ invoice.invoice_type === 'PRIMARY' ? 'اصلی' : 'تکمیلی' }}</td>
                    <td class="px-3 py-2">{{ formatDateTime(invoice.issued_at) }}</td>
                    <td class="px-3 py-2 font-bold">{{ formatCurrency(invoice.final_amount_toman) }}</td>
                    <td class="px-3 py-2"><span class="rounded-full px-3 py-1 text-xs font-black" :class="invoice.settlement_status === 'PAID' ? 'bg-emerald-100 text-emerald-800' : invoice.settlement_status === 'PARTIAL' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'">{{ settlementLabel(invoice.settlement_status) }}</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section class="overflow-hidden rounded-3xl border border-emerald-100 bg-white shadow-sm">
            <div class="border-b border-slate-100 px-5 py-4"><h3 class="text-base font-black text-[#204b44]">ثبت پرداخت جدید</h3><p class="mt-1 text-xs text-slate-500">مبلغ، روش پرداخت و زمان دریافت را وارد کنید.</p></div>
            <div class="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
              <div class="space-y-1">
                <label for="payment-amount" class="block text-sm font-semibold text-slate-700">مبلغ پرداخت (تومان)</label>
                <div class="flex gap-2">
                  <input id="payment-amount" v-model="form.amount_toman" type="number" min="1" inputmode="numeric" class="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-[#fbfdfc] px-3 outline-none focus:border-emerald-500" />
                  <button v-if="Number(summary?.balance_toman) > 0" type="button" class="app-button-secondary whitespace-nowrap px-2 text-xs" @click="form.amount_toman = String(summary.balance_toman)">کل مانده</button>
                </div>
                <p v-if="Number(form.amount_toman) > 0" class="text-xs font-bold text-emerald-700">{{ formatCurrency(form.amount_toman) }}</p>
              </div>
              <div class="space-y-1"><span class="text-sm font-semibold text-slate-700">روش پرداخت</span><CustomSelect v-model="form.payment_method" :options="paymentMethodOptions" :trigger-class="selectTriggerClass" /></div>
              <div class="space-y-1"><span class="text-sm font-semibold text-slate-700">حساب مقصد</span><CustomSelect v-model="form.bank_account_id" :options="bankAccountOptions" :trigger-class="selectTriggerClass" /></div>
              <div class="payment-picker-field w-full space-y-1"><span class="text-sm font-semibold text-slate-700">تاریخ پرداخت</span><JalaliDatePicker v-model="form.paid_date" input-class="!h-10 bg-white" /></div>
              <div class="payment-picker-field w-full space-y-1"><span class="text-sm font-semibold text-slate-700">ساعت پرداخت</span><TimePicker24 v-model="form.paid_time" input-class="!h-10" /></div>
              <label class="space-y-1 sm:col-span-2 lg:col-span-3"><span class="text-sm font-semibold text-slate-700">توضیحات</span><input v-model.trim="form.notes" type="text" maxlength="2000" class="h-11 w-full rounded-xl border border-slate-200 bg-[#fbfdfc] px-3 outline-none focus:border-emerald-500" /></label>
            </div>
            <p v-if="errorMessage" class="mx-4 mb-3 rounded bg-rose-50 px-3 py-2 text-sm text-rose-700">{{ errorMessage }}</p>
            <div class="flex justify-end border-t border-slate-100 px-5 py-4"><button type="button" class="rounded-xl bg-gradient-to-l from-[#0a7662] to-[#095847] px-5 py-3 text-sm font-black text-white shadow-[0_8px_20px_-8px_rgba(4,120,87,0.75)] disabled:opacity-50" :disabled="saving" @click="prepareRecord">ثبت پرداخت</button></div>
          </section>

          <details v-if="summary?.payments?.length" class="rounded-3xl border border-emerald-100 bg-white p-4 text-sm shadow-sm">
            <summary class="cursor-pointer font-black text-[#204b44]">سوابق پرداخت و ابطال</summary>
            <div class="mt-3 space-y-2">
              <div v-for="payment in summary.payments" :key="payment.id" class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 py-2">
                <span>{{ formatDateTime(payment.paid_at) }} — {{ formatCurrency(payment.amount_toman) }} — {{ methodLabel(payment.payment_method) }}</span>
                <span v-if="payment.voided_at" class="text-slate-500">باطل‌شده</span>
                <button v-else type="button" class="text-rose-700 underline" :disabled="saving" @click="paymentToVoid = payment">ابطال</button>
              </div>
            </div>
          </details>
        </div>
      </div>
    </div>
  </Teleport>

  <ConfirmModal :is-open="Boolean(pendingPayment)" title="تأیید ثبت پرداخت"
    :message="`مبلغ ${formatCurrency(pendingPayment?.amount_toman)} به‌عنوان پرداخت ثبت شود؟`"
    :loading="saving" confirm-text="بله، ثبت شود" loading-text="در حال ثبت..."
    @confirm="emit('record', pendingPayment)" @cancel="pendingPayment = null" />
  <ConfirmModal :is-open="Boolean(paymentToVoid)" title="ابطال پرداخت"
    :message="`پرداخت ${formatCurrency(paymentToVoid?.amount_toman)} باطل شود؟ سابقه آن در سیستم باقی می‌ماند.`"
    :loading="saving" confirm-text="بله، باطل شود" loading-text="در حال ابطال..."
    @confirm="emit('void', paymentToVoid.id)" @cancel="paymentToVoid = null" />
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue';
import ConfirmModal from '../ConfirmModal.vue';
import JalaliDatePicker from '../JalaliDatePicker.vue';
import TimePicker24 from '../TimePicker24.vue';
import CustomSelect from '../CustomSelect.vue';
import { settingsService } from '../../modules/settings/api/settings.service';
import { getCurrentPersianDate, toGregorianDate, toPersianDate } from '../../utils/dateConverter';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  summary: { type: Object, default: null },
  selectedInvoice: { type: Object, default: null },
  saving: { type: Boolean, default: false }
});
const emit = defineEmits(['close', 'record', 'void']);
const form = reactive({ amount_toman: '', payment_method: 'CARD_TRANSFER', bank_account_id: '', paid_date: '', paid_time: '', notes: '' });
const bankAccounts = ref([]);
const bankAccountOptions = computed(() => [{ value: '', label: 'انتخاب حساب' }, ...bankAccounts.value.filter((row) => row.is_active).map((row) => ({ value: row.id, label: row.label }))]);
const paymentMethodOptions = [{ value: 'CASH', label: 'نقدی' }, { value: 'POS', label: 'کارت‌خوان' }, { value: 'CARD_TRANSFER', label: 'کارت‌به‌کارت' }, { value: 'OTHER', label: 'سایر' }];
const selectTriggerClass = 'h-11 rounded-xl border border-emerald-100 bg-[#f7fbf9] px-4 text-sm font-bold text-slate-800 shadow-sm transition hover:border-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500';
const pendingPayment = ref(null);
const paymentToVoid = ref(null);
const errorMessage = ref('');

watch(() => props.isOpen, (open) => {
  if (open) { resetForm(); settingsService.getBankAccounts().then((response) => { bankAccounts.value = response.data; }); }
  else { pendingPayment.value = null; paymentToVoid.value = null; }
});
watch(() => props.summary?.total_paid_toman, () => {
  if (props.isOpen) { pendingPayment.value = null; paymentToVoid.value = null; resetForm(); }
});

function resetForm() {
  const now = new Date();
  const today = getCurrentPersianDate();
  form.amount_toman = '';
  form.payment_method = 'CARD_TRANSFER';
  form.bank_account_id = '';
  form.paid_date = `${today.year}/${String(today.month).padStart(2, '0')}/${String(today.day).padStart(2, '0')}`;
  form.paid_time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  form.notes = '';
  errorMessage.value = '';
}

function prepareRecord() {
  errorMessage.value = '';
  const amount = Number(form.amount_toman);
  if (!Number.isInteger(amount) || amount < 1) return setError('مبلغ پرداخت باید بیشتر از صفر باشد');
  if (form.payment_method !== 'CASH' && !form.bank_account_id) return setError('حساب مقصد را انتخاب کنید');
  if (!form.paid_date || !form.paid_time) return setError('تاریخ و ساعت پرداخت الزامی است');
  pendingPayment.value = {
    amount_toman: amount,
    payment_method: form.payment_method,
    bank_account_id: form.bank_account_id || null,
    paid_at: `${toGregorianDate(form.paid_date)}T${form.paid_time}:00+03:30`,
    notes: form.notes || null
  };
}

function setError(message) { errorMessage.value = message; }
function settlementLabel(status) { return ({ UNPAID: 'تسویه‌نشده', PARTIAL: 'تسویه جزئی', PAID: 'تسویه کامل' })[status] || status; }
function methodLabel(method) { return ({ CASH: 'نقدی', POS: 'کارت‌خوان', CARD_TRANSFER: 'کارت‌به‌کارت', OTHER: 'سایر' })[method] || method; }
function formatCurrency(value) { return `${Number(value || 0).toLocaleString('fa-IR')} تومان`; }
function formatDateTime(value) {
  if (!value) return '—';
  const text = String(value);
  const date = new Date(text);
  const localDate = Number.isNaN(date.getTime()) ? text.slice(0, 10) : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(date);
  const localTime = Number.isNaN(date.getTime()) ? text.slice(11, 16) : new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tehran' }).format(date);
  return `${toPersianDate(localDate)} - ${localTime}`;
}
</script>

<style scoped>
.payment-picker-field :deep(.jalali-picker),
.payment-picker-field :deep(.jalali-picker__field),
.payment-picker-field :deep(.time-picker-24) { height: 2.75rem; }
</style>
