<template>
  <section class="ops-panel mt-5" aria-label="پرداخت‌های حساب مشتری">
    <header class="ops-hero"><span class="ops-eyebrow">حساب مشتری / دریافت‌ها</span><h2 class="ops-title">پرداخت به حساب مشتری</h2>
      <p class="ops-description">پرداخت به قدیمی‌ترین بدهی‌های باز اختصاص می‌یابد؛ مبلغ اضافه به بستانکاری مشتری می‌رود.</p></header>
    <div class="ops-content"><div class="ops-metrics"><div class="ops-metric"><span class="ops-metric__label">بستانکاری تخصیص‌نیافته</span><strong class="ops-metric__value">{{ money(credit) }}</strong></div>
      <div class="ops-metric ops-metric--blue"><span class="ops-metric__label">دریافت‌های ثبت‌شده</span><strong class="ops-metric__value">{{ payments.length.toLocaleString('fa-IR') }}</strong></div></div></div>
    <form class="payment-form" @submit.prevent="record">
      <div class="payment-form__intro"><span>دریافت جدید</span><strong>ثبت مبلغ دریافتی</strong><small>مبلغ به ترتیب سررسید به بدهی‌های باز اختصاص می‌یابد.</small></div>
      <div class="payment-form__fields">
      <label class="app-filter-field payment-form__amount"><span class="app-filter-label">مبلغ (تومان)</span><input v-model.number="amount" type="number" min="1" class="app-filter-control" placeholder="مبلغ را وارد کنید" required /></label>
      <label class="app-filter-field"><span class="app-filter-label">روش پرداخت</span><select v-model="method" class="app-filter-control"><option value="CARD_TRANSFER">کارت‌به‌کارت</option><option value="POS">کارت‌خوان</option><option value="CASH">نقدی</option><option value="OTHER">سایر</option></select></label>
      <label class="app-filter-field"><span class="app-filter-label">حساب مقصد</span><select v-model="bankAccountId" class="app-filter-control"><option value="">انتخاب حساب</option><option v-for="account in activeAccounts" :key="account.id" :value="account.id">{{ account.label }}</option></select></label>
      <label class="app-filter-field"><span class="app-filter-label">شماره پیگیری</span><input v-model.trim="reference" class="app-filter-control" maxlength="255" /></label>
      <label class="app-filter-field"><span class="app-filter-label">تاریخ</span><JalaliDatePicker v-model="day" input-class="app-filter-control" /></label>
      <label class="app-filter-field"><span class="app-filter-label">ساعت</span><TimePicker24 v-model="time" input-class="app-filter-control" /></label>
      </div>
      <div class="payment-form__footer"><span>پس از ثبت، جزئیات تخصیص در سابقه دریافت دیده می‌شود.</span><button class="app-button-primary" type="submit" :disabled="busy">{{ busy ? 'در حال ثبت...' : 'ثبت دریافت' }}</button></div>
    </form>
    <div class="ops-content"><p v-if="error" class="mb-3 text-rose-700" role="alert">{{ error }}</p>
      <div class="ops-section"><div class="ops-section__head"><h3 class="ops-section__title">سابقه دریافت</h3><span class="ops-pill">{{ payments.length.toLocaleString('fa-IR') }} مورد</span></div>
      <div v-for="payment in payments" :key="payment.id" class="payment-history-card" :class="{ 'payment-history-card--void': payment.voided_at }">
      <div class="payment-history-card__head"><div><small>مبلغ دریافتی</small><strong>{{ money(payment.amount_toman) }}</strong></div><span class="payment-history-card__badge">{{ payment.voided_at ? 'باطل‌شده' : 'ثبت‌شده' }}</span></div>
      <div class="payment-history-card__meta"><span>حساب: {{ payment.bank_account_name || 'بدون حساب مقصد' }}</span><span>ثبت‌کننده: {{ payment.received_by_name || '—' }}</span><span>بستانکاری: {{ money(payment.credit_toman) }}</span></div>
      <details v-if="payment.allocations?.length" class="payment-history-card__allocations">
        <summary>جزئیات تخصیص به بدهی‌ها</summary>
        <ul>
          <li v-for="(allocation, index) in payment.allocations" :key="index">
            {{ allocation.target_type === 'LIST' ? 'لیست' : 'فاکتور' }} {{ allocation.reference }}: {{ money(allocation.amount_toman) }}
          </li>
        </ul>
      </details>
      <button v-if="!payment.voided_at" type="button" class="payment-history-card__void" @click="voidEntry(payment)">ابطال دریافت</button>
      </div><p v-if="!payments.length" class="ops-empty">پرداختی برای این مشتری ثبت نشده است.</p></div></div>
    <ConfirmModal :is-open="Boolean(voidTarget)" title="ابطال پرداخت" :message="`پرداخت ${money(voidTarget?.amount_toman)} باطل شود؟ سهم آن از بدهی‌ها آزاد می‌شود و در تاریخچه قابل بازیابی است.`"
      confirm-text="بله، ابطال شود" confirm-variant="danger" :loading="busy" @confirm="confirmVoid" @cancel="voidTarget = null" />
  </section>
</template>
<script setup>
import { computed, onMounted, ref } from 'vue';
import api from '../../utils/api';
import { settingsService } from '../../modules/settings/api/settings.service';
import { getApiErrorMessage } from '../../utils/apiError';
import { getCurrentPersianDate, toGregorianDate } from '../../utils/dateConverter';
import JalaliDatePicker from '../JalaliDatePicker.vue';
import TimePicker24 from '../TimePicker24.vue';
import ConfirmModal from '../ConfirmModal.vue';
const props = defineProps({ customerId: { type: Number, required: true } });
const emit = defineEmits(['updated']);
const current = getCurrentPersianDate();
const day = ref(`${current.year}/${String(current.month).padStart(2, '0')}/${String(current.day).padStart(2, '0')}`);
const time = ref(`${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`);
const amount = ref(''); const method = ref('CARD_TRANSFER'); const bankAccountId = ref(''); const reference = ref('');
const payments = ref([]); const accounts = ref([]); const busy = ref(false); const error = ref('');
const voidTarget = ref(null);
const activeAccounts = computed(() => accounts.value.filter((account) => account.is_active));
const credit = computed(() => payments.value.reduce((sum, payment) => sum + Number(payment.credit_toman || 0), 0));
const money = (value) => `${Number(value || 0).toLocaleString('fa-IR')} تومان`;
async function load() {
  const [account, banks] = await Promise.all([api.get(`/customers/${props.customerId}/payments`), settingsService.getBankAccounts()]);
  payments.value = account.data.payments; accounts.value = banks.data;
}
async function record() {
  busy.value = true; error.value = '';
  try {
    if (method.value !== 'CASH' && !bankAccountId.value) throw new Error('حساب مقصد را انتخاب کنید');
    await api.post(`/customers/${props.customerId}/payments`, {
      amount_toman: amount.value, payment_method: method.value, bank_account_id: bankAccountId.value || null,
      reference_number: reference.value || null, paid_at: `${toGregorianDate(day.value)}T${time.value}:00+03:30`
    });
    amount.value = ''; reference.value = ''; await load(); emit('updated');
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
.payment-form { margin: 0 1.25rem 1.25rem; overflow: hidden; border: 1px solid #d5e5dd; border-radius: 1rem; background: #f7fbf8; }
.payment-form__intro { display: grid; gap: .15rem; padding: 1.1rem 1.25rem; border-bottom: 1px solid #dce9e1; background: #eaf5ee; color: #155945; }
.payment-form__intro span { font-size: .73rem; font-weight: 700; }
.payment-form__intro strong { font-size: 1.08rem; }
.payment-form__intro small { color: #567466; }
.payment-form__fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 1rem; padding: 1.3rem; }
.payment-form__amount { grid-column: span 2; }
.payment-form__amount input { font-size: 1.2rem; font-weight: 800; }
.payment-form__footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .8rem; padding: .8rem 1.3rem; border-top: 1px solid #e0eae4; color: #5b7368; font-size: .78rem; }
.payment-history-card { position: relative; margin-bottom: .8rem; padding: 1rem 1.15rem; border: 1px solid #e0e9e3; border-radius: .9rem; background: white; box-shadow: 0 3px 14px #163b2308; }
.payment-history-card--void { opacity: .64; }
.payment-history-card__head, .payment-history-card__meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .4rem 1rem; }
.payment-history-card__head div { display: grid; gap: .12rem; }
.payment-history-card__head small { color: #647a6d; }
.payment-history-card__head strong { color: #173c30; font-size: 1.13rem; }
.payment-history-card__badge { padding: .25rem .65rem; border-radius: 2rem; background: #e6f4ec; color: #11734b; font-size: .73rem; }
.payment-history-card__meta { justify-content: flex-start; margin-top: .8rem; color: #546b5f; font-size: .8rem; }
.payment-history-card__allocations { margin-top: .9rem; padding-top: .7rem; border-top: 1px solid #e7eee8; font-size: .8rem; }
.payment-history-card__allocations summary { width: fit-content; cursor: pointer; color: #0c7665; font-weight: 700; }
.payment-history-card__allocations ul { display: grid; gap: .35rem; margin-top: .5rem; padding: .6rem 1rem; border-radius: .6rem; background: #f6faf7; }
.payment-history-card__void { margin-top: .8rem; color: #b42336; font-size: .78rem; text-decoration: underline; }
@media (max-width: 640px) { .payment-form__amount { grid-column: span 1; } .payment-form { margin-inline: .75rem; } }
</style>
