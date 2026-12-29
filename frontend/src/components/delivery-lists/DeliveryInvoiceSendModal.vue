<template>
  <Teleport to="body">
    <div v-if="isOpen" class="fixed inset-0 z-[160] flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:p-6"
      @click.self="!saving && emit('close')">
      <div class="ops-dialog flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-[28px] border border-white/70 bg-[#f6f9fc] shadow-[0_32px_90px_-22px_rgba(13,36,64,0.65)]">
        <header class="relative flex shrink-0 flex-wrap items-center justify-between gap-4 overflow-hidden bg-gradient-to-l from-[#164f72] via-[#1b7290] to-[#21415f] px-5 py-5 text-white sm:px-7">
          <div class="absolute -left-8 -top-20 h-48 w-48 rounded-full border border-white/15"></div>
          <div class="relative flex items-center gap-4">
            <span class="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 text-2xl shadow-inner">✉</span>
            <div>
              <p class="text-[11px] font-bold tracking-widest text-sky-100">ثبت و پیگیری ارسال</p>
              <h3 class="mt-1 text-xl font-black">ارسال فاکتور به مشتری</h3>
              <p class="mt-1 text-xs text-sky-50/90">شماره فاکتور {{ invoice?.invoice_number || '—' }}</p>
            </div>
          </div>
          <button type="button" class="relative rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/20"
            :disabled="saving" @click="emit('close')">بستن</button>
        </header>

        <div class="space-y-4 overflow-y-auto p-4 sm:p-6">
          <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-100 bg-white px-4 py-3 shadow-sm">
            <div><p class="text-xs font-bold text-slate-400">وضعیت ارسال به مشتری</p><p class="mt-1 text-sm font-black text-slate-800">فاکتور {{ invoice?.invoice_number || '—' }}</p></div>
            <span class="rounded-full px-3 py-1.5 text-xs font-black" :class="invoice?.send_status === 'SENT' ? 'bg-sky-100 text-sky-800' : 'bg-rose-100 text-rose-800'">
              {{ invoice?.send_status === 'SENT' ? '● ارسال‌شده' : '● ارسال‌نشده' }}</span>
          </div>

          <form class="rounded-3xl border border-sky-100 bg-white p-5 shadow-sm sm:p-6" @submit.prevent="submit">
            <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div><h4 class="text-base font-black text-[#183f5c]">ثبت ارسال به مشتری</h4><p class="mt-1 text-xs text-slate-500">روش ارسال و زمان تحویل فاکتور را ثبت کنید.</p></div>
              <span class="rounded-full bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800">فاکتور {{ invoice?.invoice_number || '—' }}</span>
            </div>
            <div class="grid gap-4 md:grid-cols-3">
              <div class="grid gap-1.5 text-xs font-bold text-slate-600"><span>روش ارسال</span>
                <CustomSelect v-model="form.channel" :options="channelOptions" :trigger-class="selectTriggerClass" />
              </div>
              <label class="grid gap-1.5 text-xs font-bold text-slate-600">تاریخ ارسال
                <JalaliDatePicker v-model="form.sent_date" input-class="h-11 bg-white rounded-xl" />
              </label>
              <label class="grid gap-1.5 text-xs font-bold text-slate-600">ساعت ارسال
                <TimePicker24 v-model="form.sent_time" input-class="h-11 rounded-xl" />
              </label>
            </div>
            <div class="mt-6 flex flex-wrap gap-3 border-t border-slate-100 pt-5">
              <button type="submit" class="rounded-xl bg-gradient-to-l from-[#117b9a] to-[#155c83] px-5 py-3 text-sm font-black text-white shadow-[0_8px_20px_-8px_rgba(14,116,144,0.7)] disabled:opacity-50" :disabled="saving">
                {{ saving ? 'در حال ثبت...' : (invoice?.send_status === 'SENT' ? 'ثبت ارسال مجدد' : 'ثبت ارسال فاکتور') }}
              </button>
              <button v-if="invoice?.send_status === 'SENT'" type="button"
                class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700 disabled:opacity-50" :disabled="saving"
                @click="emit('request-unsent')">برگرداندن به ارسال‌نشده</button>
            </div>
          </form>

          <section class="overflow-hidden rounded-3xl border border-sky-100 bg-white shadow-sm">
            <div class="border-b border-slate-100 px-5 py-4"><h4 class="text-base font-black text-[#183f5c]">تاریخچه ارسال</h4><p class="mt-1 text-xs text-slate-500">همه ثبت‌های ارسال این فاکتور</p></div>
            <div class="overflow-x-auto p-4">
              <table class="w-full min-w-[620px] border-separate border-spacing-0 overflow-hidden rounded-xl text-sm">
                <thead class="bg-sky-50">
                  <tr>
                    <th v-for="heading in ['وضعیت','زمان','روش','ثبت‌کننده','یادداشت']" :key="heading"
                      class="border-b border-sky-100 px-3 py-3 text-right text-xs font-bold text-sky-900">{{ heading }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-if="!invoice?.send_logs?.length">
                    <td colspan="5" class="px-3 py-8 text-center text-sm text-slate-400">هنوز سابقه ارسالی ثبت نشده است.</td>
                  </tr>
                  <tr v-for="log in invoice?.send_logs || []" :key="log.id">
                    <td class="border-b border-slate-100 px-3 py-3">
                      <span class="app-badge" :class="log.status === 'SENT' ? 'bg-cyan-100 text-cyan-700' : 'bg-rose-100 text-rose-700'">
                        {{ log.status === 'SENT' ? 'ارسال' : 'لغو / ناموفق' }}
                      </span>
                    </td>
                    <td class="border-b border-slate-100 px-3 py-3 text-sm">{{ formatDateTime(log.sent_at) }}</td>
                    <td class="border-b border-slate-100 px-3 py-3 text-sm">{{ channelLabel(log.channel) }}</td>
                    <td class="border-b border-slate-100 px-3 py-3 text-sm">{{ log.sent_by_name || '—' }}</td>
                    <td class="border-b border-slate-100 px-3 py-3 text-sm">{{ log.notes || '—' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { reactive, watch } from 'vue';
import JalaliDatePicker from '../JalaliDatePicker.vue';
import TimePicker24 from '../TimePicker24.vue';
import CustomSelect from '../CustomSelect.vue';
import { getCurrentPersianDate, toGregorianDate, toPersianDate } from '../../utils/dateConverter';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  invoice: { type: Object, default: null },
  saving: { type: Boolean, default: false }
});

const emit = defineEmits(['close', 'save', 'request-unsent']);
const form = reactive({ channel: 'EITA', sent_date: '', sent_time: '' });
const channelOptions = [
  { value: 'EITA', label: 'ایتا' }, { value: 'BALE', label: 'بله' },
  { value: 'WHATSAPP', label: 'واتساپ' }, { value: 'TELEGRAM', label: 'تلگرام' },
  { value: 'PRINT', label: 'چاپی' }, { value: 'OTHER', label: 'سایر' }
];
const selectTriggerClass = 'h-11 rounded-xl border border-sky-100 bg-[#f7fbff] px-4 text-sm font-bold text-slate-800 shadow-sm transition hover:border-sky-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500';
watch(() => props.isOpen, (isOpen) => {
  if (!isOpen) return;
  const now = new Date();
  const today = getCurrentPersianDate();
  form.channel = 'EITA';
  form.sent_date = `${today.year}/${String(today.month).padStart(2, '0')}/${String(today.day).padStart(2, '0')}`;
  form.sent_time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}, { immediate: true });

function submit() {
  if (!form.sent_date || !form.sent_time) return;
  emit('save', {
    send_status: 'SENT',
    channel: form.channel,
    sent_at: `${toGregorianDate(form.sent_date)}T${form.sent_time}:00+03:30`
  });
}

function channelLabel(channel) {
  return ({ EITA: 'ایتا', BALE: 'بله', WHATSAPP: 'واتساپ', TELEGRAM: 'تلگرام', PRINT: 'چاپی', MANUAL: 'ارسال دستی', OTHER: 'سایر' })[channel] || channel;
}

function formatDateTime(value) {
  if (!value) return '—';
  const text = String(value);
  return `${toPersianDate(text.slice(0, 10))} - ${text.slice(11, 16)}`;
}
</script>
