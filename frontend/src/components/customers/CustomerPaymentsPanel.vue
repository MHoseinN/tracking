<template>
  <section class="ops-panel customer-payment-panel mt-5" aria-label="پرداخت مشتری">
    <header class="payment-hero"><div class="payment-hero__title"><span class="payment-hero__mark" aria-hidden="true">↙</span><h2>پرداخت مشتری</h2></div>
      <div class="payment-hero__metrics"><div><small>بستانکاری تخصیص‌نیافته</small><strong>{{ money(credit) }}</strong></div><div><small>دریافت‌های ثبت‌شده</small><strong>{{ payments.length.toLocaleString('fa-IR') }}</strong></div></div>
    </header>
    <form class="payment-form" @submit.prevent="record">
      <div class="payment-form__fields">
      <div class="app-filter-field payment-form__amount"><label for="customer-payment-amount" class="app-filter-label">مبلغ (تومان)</label><div class="payment-form__amount-control"><input id="customer-payment-amount" v-model.number="amount" type="number" min="1" class="app-filter-control" placeholder="مبلغ را وارد کنید" required /><button type="button" class="payment-form__all-debt" :disabled="debtToman <= 0 || busy" @click="amount = debtToman">کل بدهی</button></div><small v-if="Number(amount) > 0" class="payment-form__conversion">{{ money(amount) }}</small></div>
      <label class="app-filter-field"><span class="app-filter-label">حساب مقصد</span><CustomSelect v-model="bankAccountId" :options="bankOptions" trigger-class="app-filter-control" /></label>
      <label class="app-filter-field payment-form__date"><span class="app-filter-label">تاریخ</span><JalaliDatePicker v-model="day" input-class="app-filter-control" /></label>
      <label class="app-filter-field"><span class="app-filter-label">ساعت</span><TimePicker24 v-model="time" input-class="app-filter-control" /></label>
      </div>
      <div class="payment-form__footer"><span>پرداخت به‌ترتیب به بدهی‌های قدیمی‌تر اختصاص می‌یابد.</span><button class="app-button-primary payment-form__submit" type="submit" :disabled="busy">{{ busy ? 'در حال ثبت...' : 'ثبت دریافت' }}</button></div>
    </form>
    <div class="ops-content"><p v-if="error" class="mb-3 text-rose-700" role="alert">{{ error }}</p>
      <div class="ops-section"><div class="ops-section__head"><h3 class="ops-section__title">سابقه دریافت</h3><span class="ops-pill">{{ payments.length.toLocaleString('fa-IR') }} مورد</span></div>
        <div class="ops-table-wrap"><table class="ops-table payment-history-table"><thead><tr><th>تاریخ پرداخت</th><th>مبلغ پرداختی</th><th>حساب مقصد</th><th>مانده بدهی پس از پرداخت</th><th>بستانکاری</th><th>وضعیت و جزئیات</th></tr></thead>
          <tbody><tr v-for="payment in payments" :key="payment.id" :class="{ 'payment-history-table__void': payment.voided_at }">
            <td>{{ paymentDate(payment.paid_at) }}</td><td class="payment-history-table__amount">{{ money(payment.amount_toman) }}</td><td>{{ payment.bank_account_name || (payment.payment_method === 'CASH' ? 'نقدی' : 'بدون حساب مقصد') }}</td>
            <td>{{ payment.balance_after_toman == null ? '—' : money(payment.balance_after_toman) }}</td><td>{{ payment.credit_after_toman == null ? '—' : money(payment.credit_after_toman) }}</td>
            <td><span class="payment-history-table__status" :class="{ 'is-void': payment.voided_at }">{{ payment.voided_at ? 'باطل‌شده' : 'ثبت‌شده' }}</span>
              <details v-if="payment.allocations?.length" class="payment-history-table__details"><summary>جزئیات تخصیص</summary><ul><li v-for="(allocation, index) in payment.allocations" :key="index">{{ allocation.target_type === 'LIST' ? 'لیست' : 'فاکتور' }} {{ allocation.reference }}: {{ money(allocation.amount_toman) }}</li></ul></details>
              <button v-if="!payment.voided_at" type="button" class="payment-history-table__void-action" @click="voidEntry(payment)">ابطال</button></td>
          </tr><tr v-if="!payments.length"><td colspan="6" class="ops-empty">پرداختی برای این مشتری ثبت نشده است.</td></tr></tbody></table></div>
        <p v-if="payments.some((payment) => payment.balance_after_toman == null)" class="payment-history-table__note">مانده تاریخی پرداخت‌های قدیمی ثبت نشده است؛ از پرداخت‌های جدید نمایش داده می‌شود.</p>
      </div></div>
    <ConfirmModal :is-open="Boolean(voidTarget)" title="ابطال پرداخت" :message="`پرداخت ${money(voidTarget?.amount_toman)} باطل شود؟ سهم آن از بدهی‌ها آزاد می‌شود و در تاریخچه قابل بازیابی است.`"
      confirm-text="بله، ابطال شود" confirm-variant="danger" :loading="busy" @confirm="confirmVoid" @cancel="voidTarget = null" />
  </section>
</template>
<script setup>
import { computed, onMounted, ref } from 'vue';
import api from '../../utils/api';
import { settingsService } from '../../modules/settings/api/settings.service';
import { getApiErrorMessage } from '../../utils/apiError';
import { getCurrentPersianDate, toGregorianDate, toPersianDate } from '../../utils/dateConverter';
import JalaliDatePicker from '../JalaliDatePicker.vue';
import TimePicker24 from '../TimePicker24.vue';
import ConfirmModal from '../ConfirmModal.vue';
import CustomSelect from '../CustomSelect.vue';
const props = defineProps({ customerId: { type: Number, required: true }, debtToman: { type: Number, default: 0 } });
const emit = defineEmits(['updated']);
const current = getCurrentPersianDate();
const day = ref(`${current.year}/${String(current.month).padStart(2, '0')}/${String(current.day).padStart(2, '0')}`);
const time = ref(`${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`);
const amount = ref(''); const bankAccountId = ref('');
const payments = ref([]); const accounts = ref([]); const busy = ref(false); const error = ref('');
const voidTarget = ref(null);
const activeAccounts = computed(() => accounts.value.filter((account) => account.is_active));
const bankOptions = computed(() => [{ value: '', label: 'انتخاب حساب' },
  ...activeAccounts.value.map((account) => ({ value: String(account.id), label: account.label })),
  { value: 'CASH', label: 'دریافت نقدی (بدون حساب)' }
]);
const credit = computed(() => payments.value.reduce((sum, payment) => sum + Number(payment.credit_toman || 0), 0));
const money = (value) => `${Number(value || 0).toLocaleString('fa-IR')} تومان`;
function paymentDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return toPersianDate(String(value).slice(0, 10));
  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(date);
  const localTime = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tehran' }).format(date);
  return `${toPersianDate(localDate)}، ${localTime}`;
}
async function load() {
  const [account, banks] = await Promise.all([api.get(`/customers/${props.customerId}/payments`), settingsService.getBankAccounts()]);
  payments.value = account.data.payments; accounts.value = banks.data;
}
async function record() {
  busy.value = true; error.value = '';
  try {
    if (!bankAccountId.value) throw new Error('حساب مقصد یا دریافت نقدی را انتخاب کنید');
    await api.post(`/customers/${props.customerId}/payments`, {
      amount_toman: amount.value, payment_method: bankAccountId.value === 'CASH' ? 'CASH' : 'CARD_TRANSFER',
      bank_account_id: bankAccountId.value === 'CASH' ? null : bankAccountId.value,
      reference_number: null, paid_at: `${toGregorianDate(day.value)}T${time.value}:00+03:30`
    });
    amount.value = ''; await load(); emit('updated');
  } catch (cause) { error.value = getApiErrorMessage(cause, cause.message || 'ثبت پرداخت انجام نشد'); }
  finally { busy.value = false; }
}
function voidEntry(payment) { voidTarget.value = payment; }
async function confirmVoid() {
  if (!voidTarget.value || busy.value) return;
  busy.value = true; error.value = '';
  try { await api.post(`/customers/${props.customerId}/payments/${voidTarget.value.id}/void`); voidTarget.value = null; await load(); emit('updated'); }
  catch (cause) { error.value = getApiErrorMessage(cause, 'ابطال پرداخت انجام نشد'); }
  finally { busy.value = false; }
}
onMounted(() => { load().catch((cause) => { error.value = getApiErrorMessage(cause, 'دریافت پرداخت‌ها انجام نشد'); }); });
</script>

<style scoped>
.customer-payment-panel { overflow:hidden; background:#fff; }
.payment-hero { position:relative; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:1.25rem; padding:1.45rem 1.7rem; overflow:hidden; background:linear-gradient(115deg,#07594f,#0c7767 68%,#159782); color:#fff; }
.payment-hero::after { position:absolute; inset:auto -2rem -5rem auto; width:15rem; height:15rem; border:1px solid #ffffff24; border-radius:50%; content:''; pointer-events:none; }
.payment-hero__title { z-index:1; display:flex; align-items:center; gap:.85rem; }
.payment-hero__title h2 { font-size:1.3rem; font-weight:950; }
.payment-hero__mark { display:grid; width:2.7rem; height:2.7rem; place-items:center; border:1px solid #ffffff5a; border-radius:.8rem; background:#ffffff20; font-size:1.35rem; font-weight:900; }
.payment-hero__metrics { z-index:1; display:flex; flex-wrap:wrap; gap:.65rem; }
.payment-hero__metrics div { display:grid; min-width:10rem; gap:.25rem; border:1px solid #ffffff40; border-radius:.8rem; padding:.6rem .85rem; background:#ffffff14; }
.payment-hero__metrics small { color:#d5f3e8; font-size:.69rem; font-weight:750; }
.payment-hero__metrics strong { color:#fff; font-size:.92rem; font-weight:900; }
.payment-form { margin:1.25rem 1.4rem; overflow:hidden; border:1px solid #d9e8df; border-radius:1rem; background:#fbfdfb; box-shadow:0 12px 30px #174c3410; }
.payment-form__fields { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:1.2rem 1.35rem; padding:1.5rem; }
.payment-form__fields > .app-filter-field { grid-column:span 2; min-width:0; }
.payment-form__amount-control { display:flex; align-items:stretch; gap:.6rem; }
.payment-form__amount-control input { min-width:0; flex:1; }
.payment-form__all-debt { flex:none; border:1px solid #b8dccc; border-radius:.7rem; padding:0 .9rem; background:#e9f8ef; color:#087c62; font-size:.79rem; font-weight:850; white-space:nowrap; }
.payment-form__all-debt:not(:disabled):hover { background:#d8f1e4; }
.payment-form__all-debt:disabled { opacity:.45; cursor:not-allowed; }
.payment-form__date { min-width:0; }
.payment-form__date :deep(.jalali-picker),.payment-form__date :deep(.jalali-picker__field) { width:100%; min-width:0; }
.payment-form__amount input { font-size: 1.2rem; font-weight: 800; }
.payment-form__conversion { display:block; margin-top:.4rem; color:#087c62; font-size:.72rem; font-weight:750; line-height:1.6; }
.payment-form__fields :deep(.app-filter-control) { width:100%; min-height:3.25rem; border:1px solid #cdded3; border-radius:.7rem; background:#fff; box-shadow:0 2px 6px #143b2908; }
.payment-form__fields :deep(.app-filter-control:focus-visible) { outline:2px solid #49b995; outline-offset:1px; }
.payment-form__footer { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:.8rem; padding:1rem 1.5rem; border-top:1px solid #e0eae4; background:#f0f7f2; color:#4e7060; font-size:.78rem; }
.payment-form__submit { min-width:8rem; }
.payment-history-table { min-width:780px; }
.payment-history-table th,.payment-history-table td { padding:.85rem 1rem; white-space:nowrap; }
.payment-history-table__amount { color:#075d48; font-weight:850; }
.payment-history-table__void { opacity:.55; }
.payment-history-table__status { display:inline-block; border-radius:2rem; padding:.22rem .55rem; background:#e6f4ec; color:#11734b; font-size:.72rem; font-weight:800; }
.payment-history-table__status.is-void { background:#fff0f1; color:#bd3551; }
.payment-history-table__details { margin-top:.4rem; color:#087c62; font-size:.73rem; }
.payment-history-table__details summary { width:fit-content; cursor:pointer; }
.payment-history-table__details ul { margin-top:.4rem; padding-inline-start:1rem; color:#51675d; }
.payment-history-table__void-action { margin-inline-start:.6rem; color:#ba2640; font-size:.75rem; font-weight:800; }
.payment-history-table__note { margin:.6rem 1rem 0; color:#64748b; font-size:.72rem; }
@media (max-width: 700px) { .payment-hero { padding:1.1rem; } .payment-hero__metrics { width:100%; } .payment-hero__metrics div { flex:1; min-width:8rem; } .payment-form { margin:.85rem; } .payment-form__fields { grid-template-columns:minmax(0,1fr); padding:1rem; } .payment-form__fields > .app-filter-field { grid-column:span 1; } .payment-form__footer { padding:1rem; } }
</style>
