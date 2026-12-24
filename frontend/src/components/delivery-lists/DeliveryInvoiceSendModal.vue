<template>
  <Teleport to="body">
    <div v-if="isOpen" class="fixed inset-0 z-[160] flex items-center justify-center bg-slate-950/55 p-4"
      @click.self="emit('close')">
      <div class="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <header class="flex items-center justify-between border-b border-slate-300 px-6 py-4">
          <div>
            <h3 class="text-lg font-black text-slate-900">صدور و ارسال فاکتور</h3>
            <p class="mt-1 text-xs text-slate-500">فاکتور شماره {{ invoice?.invoice_number || '—' }}</p>
          </div>
          <button type="button" class="rounded-lg border border-slate-200 px-3 py-2 text-slate-500"
            :disabled="saving" @click="emit('close')">بستن</button>
        </header>

        <div class="overflow-y-auto p-6">
          <div class="mb-5 flex items-center gap-3 rounded-lg border border-slate-300 bg-slate-50 p-4">
            <span class="text-sm font-bold text-slate-700">ارسال به مشتری:</span>
            <span class="app-badge" :class="invoice?.send_status === 'SENT' ? 'bg-cyan-100 text-cyan-700' : 'bg-rose-100 text-rose-700'">
              {{ invoice?.send_status === 'SENT' ? 'ارسال‌شده' : 'ارسال‌نشده' }}
            </span>
            <span class="text-sm font-bold text-slate-700">صدور در ایتا:</span>
            <span class="app-badge" :class="invoice?.eitaa_issued_at ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'">
              {{ invoice?.eitaa_issued_at ? 'تأییدشده' : 'در انتظار' }}
            </span>
          </div>

          <section v-if="listId" class="mb-6 rounded-lg border border-indigo-200 bg-indigo-50 p-4">
            <h4 class="text-sm font-black text-indigo-900">آماده‌سازی و ارسال به گروه ایتا</h4>

            <div class="mt-4 flex flex-wrap items-center gap-3">
              <label class="text-sm font-bold text-slate-700">قالب
                <select v-model="eitaaFormat" class="ml-2 rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="TEXT">متنی</option><option value="IMAGE">تصویری</option>
                </select>
              </label>
              <fieldset v-if="eitaaFormat === 'TEXT'" class="flex items-center gap-3 text-sm font-bold text-slate-700">
                <legend class="sr-only"> مشتری</legend>
                <span> مشتری:</span>
                <label class="flex items-center gap-1"><input v-model="eitaaSalutation" type="radio" value="MR" name="eitaa-salutation" /> آقا</label>
                <label class="flex items-center gap-1"><input v-model="eitaaSalutation" type="radio" value="MS" name="eitaa-salutation" /> خانم</label>
              </fieldset>
              <button v-if="eitaaFormat === 'TEXT'" type="button"
                class="app-button-secondary inline-flex items-center gap-2"
                :class="copiedText ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700' : ''"
                :disabled="!editedEitaaText.trim() || previewLoading" :aria-label="copiedText ? 'متن فاکتور کپی شد' : 'کپی متن فاکتور'"
                @click="copyEitaaText">
                <svg v-if="copiedText" xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m5 12 4 4L19 6" /></svg>
                <svg v-else xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2" /><path stroke-linecap="round" stroke-linejoin="round" d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></svg>
                {{ copiedText ? 'کپی شد' : 'کپی متن' }}
              </button>
            </div>
            <p v-if="eitaaError" class="mt-3 text-sm text-rose-700">{{ eitaaError }}</p>
            <div v-if="eitaaPreview" class="mt-4 rounded-lg border border-slate-200 bg-white p-3">
              <label v-if="eitaaFormat === 'TEXT'" class="block text-sm font-bold text-slate-700">
                متن پیام (قابل ویرایش)
                <textarea v-model="editedEitaaText" dir="rtl" rows="9" maxlength="3900"
                  :disabled="Boolean(pendingDispatch) || eitaaBusy"
                  class="mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white p-3 font-sans text-sm font-normal leading-7 text-slate-800 outline-none focus:border-indigo-500"
                  aria-label="متن قابل ویرایش فاکتور ایتا"></textarea>
                <span class="mt-1 block text-xs text-slate-500">{{ editedEitaaText.length }} / ۳۹۰۰ نویسه</span>
              </label>
              <img v-if="eitaaFormat === 'IMAGE' && eitaaPreview.image_base64" :src="`data:image/png;base64,${eitaaPreview.image_base64}`" alt="پیش‌نمایش تصویری فاکتور" class="max-h-96 max-w-full object-contain" />
            </div>
            <div v-if="pendingDispatch" class="mt-4 rounded-lg bg-amber-100 p-3 text-sm text-amber-900">
              {{ pendingDispatch.status === 'UNCERTAIN' ? 'نتیجه درخواست نامشخص است.' : 'درخواست ارسال توسط ایتایار پذیرفته شد.' }} لطفاً پیام را در گروه بررسی کنید.
              <div class="mt-3 flex flex-wrap gap-2">
                <button type="button" class="app-button-primary" :disabled="eitaaBusy" @click="confirmEitaa(true)">تأیید صدور در ایتا</button>
                <button type="button" class="app-button-secondary" :disabled="eitaaBusy" @click="confirmEitaa(false)">در ایتا ارسال نشده است</button>
              </div>
            </div>
            <button v-else type="button" class="app-button-primary mt-4" :disabled="eitaaBusy || previewLoading || !eitaaPreview || Boolean(invoice?.eitaa_issued_at) || (eitaaFormat === 'TEXT' && !editedEitaaText.trim())" @click="sendEitaa">
              {{ eitaaBusy ? 'در حال ارسال...' : 'ارسال به ایتا' }}
            </button>
            <button v-if="eitaaPreview && !invoice?.eitaa_issued_at" type="button"
              class="app-button-secondary mt-4 mr-2" :disabled="eitaaBusy || saving"
              @click="manualConfirmPending = true">صدور دستی</button>
            <div v-if="manualConfirmPending" class="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">
              فاکتور را در گروه ایتا بررسی کرده‌اید و صدور دستی آن را تأیید می‌کنید؟
              <div class="mt-3 flex gap-2">
                <button type="button" class="app-button-primary" :disabled="eitaaBusy" @click="confirmManualEitaa">تأیید صدور دستی</button>
                <button type="button" class="app-button-secondary" :disabled="eitaaBusy" @click="manualConfirmPending = false">انصراف</button>
              </div>
            </div>
          </section>

          <form class="mb-6" @submit.prevent="submit">
            <h4 class="mb-3 text-sm font-black text-slate-800">ارسال به مشتری</h4>
            <table class="w-full border-collapse border border-slate-300">
              <tbody>
                <tr>
                  <th class="w-40 border border-slate-300 bg-slate-100 px-4 py-3 text-right text-xs">روش ارسال</th>
                  <td class="border border-slate-300 p-2">
                    <select v-model="form.channel" class="h-11 w-full rounded-lg border border-stone-300 px-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100">
                      <option value="EITA">ایتا</option>
                      <option value="PRINT">نسخه چاپی</option>
                      <option value="MANUAL">ارسال دستی</option>
                      <option value="OTHER">سایر</option>
                    </select>
                  </td>
                  <th class="w-40 border border-slate-300 bg-slate-100 px-4 py-3 text-right text-xs">تاریخ و ساعت ارسال</th>
                  <td class="border border-slate-300 p-2">
                    <div class="grid grid-cols-2 gap-2">
                      <JalaliDatePicker v-model="form.sent_date" input-class="h-11 bg-white" />
                      <TimePicker24 v-model="form.sent_time" input-class="h-11" />
                    </div>
                  </td>
                </tr>
                <tr>
                  <th class="border border-slate-300 bg-slate-100 px-4 py-3 text-right text-xs">گیرنده / شناسه</th>
                  <td class="border border-slate-300 p-2">
                    <input v-model.trim="form.recipient" type="text" maxlength="255" placeholder="اختیاری"
                      class="h-11 w-full rounded-lg border border-stone-300 px-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100" />
                  </td>
                  <th class="border border-slate-300 bg-slate-100 px-4 py-3 text-right text-xs">یادداشت</th>
                  <td class="border border-slate-300 p-2">
                    <input v-model.trim="form.notes" type="text" maxlength="2000" placeholder="اختیاری"
                      class="h-11 w-full rounded-lg border border-stone-300 px-3 text-sm outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100" />
                  </td>
                </tr>
              </tbody>
            </table>

            <div class="mt-4 flex flex-wrap gap-3">
              <button type="submit" class="app-button-primary bg-cyan-600 hover:bg-cyan-700" :disabled="saving">
                {{ saving ? 'در حال ثبت...' : (invoice?.send_status === 'SENT' ? 'ثبت ارسال مجدد' : 'ثبت ارسال فاکتور') }}
              </button>
              <button v-if="invoice?.send_status === 'SENT'" type="button"
                class="app-button-secondary border-rose-200 bg-rose-50 text-rose-700" :disabled="saving"
                @click="emit('request-unsent')">برگرداندن به ارسال‌نشده</button>
            </div>
          </form>

          <section>
            <h4 class="mb-3 text-sm font-black text-slate-800">تاریخچه ارسال</h4>
            <div class="overflow-x-auto">
              <table class="w-full min-w-[850px] border-collapse border border-slate-300">
                <thead class="bg-slate-100">
                  <tr>
                    <th v-for="heading in ['وضعیت','زمان','روش','گیرنده','ثبت‌کننده','یادداشت']" :key="heading"
                      class="border border-slate-300 px-3 py-3 text-right text-xs text-slate-600">{{ heading }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-if="!invoice?.send_logs?.length">
                    <td colspan="6" class="border border-slate-300 px-3 py-6 text-center text-sm text-slate-400">هنوز سابقه ارسالی ثبت نشده است.</td>
                  </tr>
                  <tr v-for="log in invoice?.send_logs || []" :key="log.id">
                    <td class="border border-slate-300 px-3 py-3">
                      <span class="app-badge" :class="log.status === 'SENT' ? 'bg-cyan-100 text-cyan-700' : 'bg-rose-100 text-rose-700'">
                        {{ log.status === 'SENT' ? 'ارسال' : 'لغو / ناموفق' }}
                      </span>
                    </td>
                    <td class="border border-slate-300 px-3 py-3 text-sm">{{ formatDateTime(log.sent_at) }}</td>
                    <td class="border border-slate-300 px-3 py-3 text-sm">{{ channelLabel(log.channel) }}</td>
                    <td class="border border-slate-300 px-3 py-3 text-sm">{{ log.recipient || '—' }}</td>
                    <td class="border border-slate-300 px-3 py-3 text-sm">{{ log.sent_by_name || '—' }}</td>
                    <td class="border border-slate-300 px-3 py-3 text-sm">{{ log.notes || '—' }}</td>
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
import { reactive, ref, computed, watch } from 'vue';
import JalaliDatePicker from '../JalaliDatePicker.vue';
import TimePicker24 from '../TimePicker24.vue';
import { getCurrentPersianDate, toGregorianDate, toPersianDate } from '../../utils/dateConverter';
import { deliveryListService } from '../../modules/delivery-lists/api/deliveryList.service';
import { getApiErrorMessage } from '../../utils/apiError';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  invoice: { type: Object, default: null },
  listId: { type: [Number, String], default: null },
  saving: { type: Boolean, default: false }
});

const emit = defineEmits(['close', 'save', 'request-unsent', 'eitaa-updated']);
const form = reactive({ channel: 'EITA', sent_date: '', sent_time: '', recipient: '', notes: '' });
const eitaaFormat = ref('TEXT');
const eitaaSalutation = ref('MR');
const eitaaPreview = ref(null);
const editedEitaaText = ref('');
const previewLoading = ref(false);
const eitaaBusy = ref(false);
const eitaaError = ref('');
const copiedText = ref(false);
const manualConfirmPending = ref(false);
const pendingDispatch = computed(() => ['SENDING', 'AWAITING_CONFIRMATION', 'UNCERTAIN'].includes(eitaaPreview.value?.dispatch?.status)
  ? eitaaPreview.value.dispatch : null);

async function loadEitaaPreview() {
  if (!props.isOpen || !props.listId || !props.invoice?.id) return;
  previewLoading.value = true;
  eitaaError.value = '';
  try {
    eitaaPreview.value = (await deliveryListService.previewEitaaInvoice(props.listId, props.invoice.id, eitaaFormat.value, eitaaSalutation.value)).data;
    editedEitaaText.value = eitaaPreview.value.text || '';
    eitaaError.value = eitaaPreview.value.dispatch?.error_message || '';
  } catch (error) {
    eitaaPreview.value = null;
    eitaaError.value = getApiErrorMessage(error, 'پیش‌نمایش فاکتور آماده نشد');
  } finally { previewLoading.value = false; }
}

async function sendEitaa() {
  if (eitaaBusy.value || pendingDispatch.value) return;
  eitaaBusy.value = true;
  eitaaError.value = '';
  try {
    const result = (await deliveryListService.sendEitaaInvoice(props.listId, props.invoice.id, eitaaFormat.value, eitaaSalutation.value, editedEitaaText.value)).data;
    await loadEitaaPreview();
    if (result.error) eitaaError.value = result.error;
  } catch (error) { eitaaError.value = getApiErrorMessage(error, 'ارسال فاکتور انجام نشد'); }
  finally { eitaaBusy.value = false; }
}

async function confirmEitaa(delivered) {
  if (eitaaBusy.value) return;
  eitaaBusy.value = true;
  eitaaError.value = '';
  try {
    const result = (await deliveryListService.confirmEitaaInvoice(props.listId, props.invoice.id, delivered)).data;
    emit('eitaa-updated', result);
    manualConfirmPending.value = false;
    await loadEitaaPreview();
  } catch (error) { eitaaError.value = getApiErrorMessage(error, 'ثبت نتیجه ارسال انجام نشد'); }
  finally { eitaaBusy.value = false; }
}

async function copyEitaaText() {
  try {
    await navigator.clipboard.writeText(editedEitaaText.value);
    copiedText.value = true;
  } catch (_error) {
    eitaaError.value = 'کپی خودکار انجام نشد؛ متن را از کادر بالا انتخاب و کپی کنید.';
  }
}

async function confirmManualEitaa() {
  if (eitaaBusy.value) return;
  eitaaBusy.value = true;
  eitaaError.value = '';
  try {
    const result = (await deliveryListService.confirmManualEitaaInvoice(props.listId, props.invoice.id)).data;
    emit('eitaa-updated', result);
    manualConfirmPending.value = false;
    await loadEitaaPreview();
  } catch (error) { eitaaError.value = getApiErrorMessage(error, 'ثبت صدور دستی انجام نشد'); }
  finally { eitaaBusy.value = false; }
}

watch([() => props.isOpen, () => props.invoice?.id, eitaaFormat, eitaaSalutation], () => {
  eitaaPreview.value = null;
  copiedText.value = false;
  manualConfirmPending.value = false;
  if (props.isOpen) void loadEitaaPreview();
});
watch(editedEitaaText, () => { copiedText.value = false; });

watch(() => props.isOpen, (isOpen) => {
  if (!isOpen) return;
  const now = new Date();
  const today = getCurrentPersianDate();
  form.channel = 'EITA';
  form.sent_date = `${today.year}/${String(today.month).padStart(2, '0')}/${String(today.day).padStart(2, '0')}`;
  form.sent_time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  form.recipient = '';
  form.notes = '';
}, { immediate: true });

function submit() {
  if (!form.sent_date || !form.sent_time) return;
  emit('save', {
    send_status: 'SENT',
    channel: form.channel,
    sent_at: `${toGregorianDate(form.sent_date)}T${form.sent_time}:00+03:30`,
    recipient: form.recipient || null,
    notes: form.notes || null
  });
}

function channelLabel(channel) {
  return ({ EITA: 'ایتا', PRINT: 'نسخه چاپی', MANUAL: 'ارسال دستی', OTHER: 'سایر' })[channel] || channel;
}

function formatDateTime(value) {
  if (!value) return '—';
  const text = String(value);
  return `${toPersianDate(text.slice(0, 10))} - ${text.slice(11, 16)}`;
}
</script>
