<template>
  <Teleport to="body">
    <div v-if="isOpen" class="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/50 p-4" @click.self="emit('close')">
      <div class="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <header class="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 class="text-lg font-black text-slate-900">پرداخت و تسویه</h2>
            <p class="mt-1 text-xs text-slate-500">لیست {{ summary?.list?.list_number }} — {{ summary?.list?.customer_name_snapshot }}</p>
          </div>
          <button type="button" class="app-button-secondary" :disabled="saving" @click="emit('close')">بستن</button>
        </header>

        <div class="space-y-5 overflow-y-auto p-5">
          <section>
            <h3 class="mb-3 text-sm font-black text-slate-800">فاکتورهای این لیست</h3>
            <div class="overflow-x-auto rounded-lg border border-slate-200">
              <table class="w-full min-w-[600px] text-sm">
                <thead class="bg-slate-50"><tr><th v-for="heading in ['شماره فاکتور','نوع','تاریخ صدور','مبلغ نهایی','وضعیت تسویه']" :key="heading" class="px-3 py-2 text-right">{{ heading }}</th></tr></thead>
                <tbody>
                  <tr v-if="!summary?.invoices?.length"><td colspan="5" class="border-t px-3 py-4 text-center text-slate-500">هنوز فاکتوری برای این لیست صادر نشده است.</td></tr>
                  <tr v-for="invoice in summary?.invoices" :key="invoice.id" class="border-t border-slate-200">
                    <td class="px-3 py-2 font-bold text-indigo-700">{{ invoice.invoice_number }}</td>
                    <td class="px-3 py-2">{{ invoice.invoice_type === 'PRIMARY' ? 'اصلی' : 'تکمیلی' }}</td>
                    <td class="px-3 py-2">{{ formatDateTime(invoice.issued_at) }}</td>
                    <td class="px-3 py-2 font-bold">{{ formatCurrency(invoice.final_amount_toman) }}</td>
                    <td class="px-3 py-2">{{ settlementLabel(invoice.settlement_status) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section class="rounded-lg border border-slate-200">
            <h3 class="border-b border-slate-200 bg-slate-50 px-4 py-3 text-sm font-black text-slate-800">ثبت پرداخت جدید</h3>
            <div class="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
              <div class="space-y-1">
                <label for="payment-amount" class="block text-sm font-semibold text-slate-700">مبلغ پرداخت (تومان)</label>
                <div class="flex gap-2">
                  <input id="payment-amount" v-model="form.amount_toman" type="number" min="1" inputmode="numeric" class="h-10 min-w-0 flex-1 rounded border border-slate-300 px-3" />
                  <button v-if="Number(summary?.balance_toman) > 0" type="button" class="app-button-secondary whitespace-nowrap px-2 text-xs" @click="form.amount_toman = String(summary.balance_toman)">کل مانده</button>
                </div>
                <p v-if="Number(form.amount_toman) > 0" class="text-xs font-bold text-emerald-700">{{ formatCurrency(form.amount_toman) }}</p>
              </div>
              <label class="space-y-1"><span class="text-sm font-semibold text-slate-700">روش پرداخت</span><select v-model="form.payment_method" class="h-10 w-full rounded border border-slate-300 px-3 text-sm"><option value="CASH">نقدی</option><option value="POS">کارت‌خوان</option><option value="CARD_TRANSFER">کارت‌به‌کارت</option><option value="OTHER">سایر</option></select></label>
              <label class="space-y-1"><span class="text-sm font-semibold text-slate-700">اتصال به فاکتور</span><select v-model="form.invoice_id" class="h-10 w-full rounded border border-slate-300 px-3 text-sm"><option value="">کل لیست / بیعانه</option><option v-for="invoice in summary?.invoices" :key="invoice.id" :value="invoice.id">{{ invoice.invoice_number }}</option></select></label>
              <label class="space-y-1"><span class="text-sm font-semibold text-slate-700">شماره پیگیری</span><input v-model.trim="form.reference_number" type="text" maxlength="255" class="h-10 w-full rounded border border-slate-300 px-3" /></label>
              <div class="payment-picker-field w-full space-y-1"><span class="text-sm font-semibold text-slate-700">تاریخ پرداخت</span><JalaliDatePicker v-model="form.paid_date" input-class="!h-10 bg-white" /></div>
              <div class="payment-picker-field w-full space-y-1"><span class="text-sm font-semibold text-slate-700">ساعت پرداخت</span><TimePicker24 v-model="form.paid_time" input-class="!h-10" /></div>
              <label class="space-y-1 sm:col-span-2 lg:col-span-3"><span class="text-sm font-semibold text-slate-700">توضیحات</span><input v-model.trim="form.notes" type="text" maxlength="2000" class="h-10 w-full rounded border border-slate-300 px-3" /></label>
            </div>
            <p v-if="errorMessage" class="mx-4 mb-3 rounded bg-rose-50 px-3 py-2 text-sm text-rose-700">{{ errorMessage }}</p>
            <div class="flex justify-end border-t border-slate-200 px-4 py-3"><button type="button" class="app-button-primary" :disabled="saving" @click="prepareRecord">ثبت پرداخت</button></div>
          </section>

          <details v-if="summary?.payments?.length" class="rounded-lg border border-slate-200 p-3 text-sm">
            <summary class="cursor-pointer font-bold text-slate-700">سوابق پرداخت و ابطال</summary>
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
import { reactive, ref, watch } from 'vue';
import ConfirmModal from '../ConfirmModal.vue';
import JalaliDatePicker from '../JalaliDatePicker.vue';
import TimePicker24 from '../TimePicker24.vue';
import { getCurrentPersianDate, toGregorianDate, toPersianDate } from '../../utils/dateConverter';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  summary: { type: Object, default: null },
  saving: { type: Boolean, default: false }
});
const emit = defineEmits(['close', 'record', 'void']);
const form = reactive({ amount_toman: '', payment_method: 'CARD_TRANSFER', invoice_id: '', reference_number: '', paid_date: '', paid_time: '', notes: '' });
const pendingPayment = ref(null);
const paymentToVoid = ref(null);
const errorMessage = ref('');

watch(() => props.isOpen, (open) => {
  if (open) resetForm();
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
  form.invoice_id = '';
  form.reference_number = '';
  form.paid_date = `${today.year}/${String(today.month).padStart(2, '0')}/${String(today.day).padStart(2, '0')}`;
  form.paid_time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  form.notes = '';
  errorMessage.value = '';
}

function prepareRecord() {
  errorMessage.value = '';
  const amount = Number(form.amount_toman);
  if (!Number.isInteger(amount) || amount < 1) return setError('مبلغ پرداخت باید بیشتر از صفر باشد');
  if (!form.paid_date || !form.paid_time) return setError('تاریخ و ساعت پرداخت الزامی است');
  pendingPayment.value = {
    invoice_id: form.invoice_id ? Number(form.invoice_id) : null,
    amount_toman: amount,
    payment_method: form.payment_method,
    reference_number: form.reference_number || null,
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
