<template>
  <Teleport to="body">
    <div v-if="isOpen" class="fixed inset-0 z-[160] flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:p-6"
      @click.self="!eitaaBusy && emit('close')">
      <div class="ops-dialog flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-[28px] border border-white/70 bg-[#f5faf7] shadow-[0_32px_90px_-22px_rgba(2,38,33,0.65)]">
        <header class="relative flex shrink-0 flex-wrap items-center justify-between gap-4 overflow-hidden bg-gradient-to-l from-[#075c4f] via-[#0d7865] to-[#153e4c] px-5 py-5 text-white sm:px-7">
          <div class="absolute -left-8 -top-20 h-48 w-48 rounded-full border border-white/15"></div>
          <div class="relative flex items-center gap-4">
            <span class="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 text-2xl shadow-inner">↗</span>
            <div>
              <p class="text-[11px] font-bold tracking-widest text-emerald-100">ارسال و پیگیری در ایتا</p>
              <h3 class="mt-1 text-xl font-black">صدور فاکتور</h3>
              <p class="mt-1 text-xs text-emerald-50/90">شماره فاکتور {{ invoice?.invoice_number || '—' }}</p>
            </div>
          </div>
          <div class="relative flex items-center gap-2">
            <button type="button" class="rounded-xl border border-white/30 bg-white/15 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/25 disabled:opacity-50"
              :disabled="eitaaBusy || previewLoading || Boolean(pendingDispatch) || invoice?.edit_locked"
              :title="invoice?.edit_locked ? 'فاکتور تسویه‌شده قابل اصلاح نیست' : ''"
              @click="emit('edit-invoice')">✎ اصلاح فاکتور</button>
            <button type="button" class="rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/20"
              :disabled="eitaaBusy" @click="emit('close')">بستن</button>
          </div>
        </header>
        <div class="space-y-4 overflow-y-auto p-4 sm:p-6">
          <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-100 bg-white px-4 py-3 shadow-sm">
            <div><p class="text-xs font-bold text-slate-400">وضعیت صدور</p><p class="mt-1 text-sm font-black text-slate-800">فاکتور {{ invoice?.invoice_number || '—' }}</p></div>
            <span class="rounded-full px-3 py-1.5 text-xs font-black" :class="invoice?.eitaa_issued_at ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'">
              {{ invoice?.eitaa_issued_at ? '● صادرشده در ایتا' : '● در انتظار صدور' }}</span>
          </div>
          <section v-if="listId" class="rounded-3xl border border-emerald-100 bg-white p-4 shadow-sm sm:p-6">
            <div class="mb-4"><h4 class="text-base font-black text-[#123f38]">آماده‌سازی ارسال</h4><p class="mt-1 text-xs text-slate-500">قالب پیام را انتخاب کنید و پیش‌نمایش را بررسی کنید.</p></div>

            <div class="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-100 bg-[#f7faf9] p-4">
              <div class="grid min-w-40 flex-1 gap-1.5 text-xs font-bold text-slate-600">
                <span>روش ارسال</span>
                <CustomSelect v-model="sendMode" :options="sendModeOptions" :disabled="eitaaBusy || Boolean(pendingDispatch)" :trigger-class="selectTriggerClass" />
              </div>
              <div class="grid min-w-28 gap-1.5 text-xs font-bold text-slate-600">
                <span>مخاطب</span>
                <CustomSelect v-model="salutation" :options="salutationOptions" :disabled="eitaaBusy || Boolean(pendingDispatch)" :trigger-class="selectTriggerClass" />
              </div>
              <div v-if="sendMode === 'IMAGE'" class="grid min-w-40 flex-1 gap-1.5 text-xs font-bold text-slate-600">
                <span>قالب فایل</span>
                <CustomSelect v-model="fileFormat" :options="fileFormatOptions" :disabled="eitaaBusy || Boolean(pendingDispatch)" :trigger-class="selectTriggerClass" />
              </div>
              <a v-if="sendMode === 'IMAGE' && eitaaPreview?.file_base64" :href="fileUrl" :download="eitaaPreview.file_name"
                class="inline-flex h-11 items-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 text-sm font-black text-emerald-800 shadow-sm transition hover:bg-emerald-50">↓ دانلود {{ fileFormat }}</a>
            </div>
            <p v-if="eitaaError" class="mt-4 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{{ eitaaError }}</p>
            <div v-if="eitaaPreview" class="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div class="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-3"><span class="text-sm font-black text-slate-700">پیش‌نمایش {{ sendMode === 'TEXT' ? 'پیام متنی' : 'فایل فاکتور' }}</span><span class="text-xs font-semibold text-slate-400">پیش از ارسال بررسی کنید</span></div>
              <div class="p-4">
              <div v-if="eitaaPreview.file_base64">
                <iframe v-if="fileFormat === 'PDF'" :src="fileUrl"
                  title="پیش‌نمایش PDF فاکتور" class="h-80 w-full rounded-xl border border-slate-100 bg-slate-50"></iframe>
                <img v-else :src="fileUrl" alt="پیش‌نمایش فاکتور" class="max-h-80 w-full rounded-xl bg-slate-50 object-contain" />
              </div>
              <p v-if="sendMode === 'IMAGE' && captionText" class="mt-3 whitespace-pre-line rounded-xl bg-emerald-50/70 p-4 text-sm leading-7 text-slate-700">{{ captionText }}</p>
              <label v-if="sendMode === 'TEXT'" class="block text-sm font-semibold text-slate-700">
                <textarea v-model="eitaaMessage" rows="7" maxlength="3900"
                  class="w-full resize-y rounded-xl border border-slate-200 bg-[#fbfdfc] p-4 text-sm font-normal leading-7 text-slate-800 outline-none focus:border-emerald-500"
                  :disabled="eitaaBusy || Boolean(pendingDispatch)"></textarea>
              </label>
              <div v-if="sendMode === 'TEXT'" class="mt-2 flex items-center justify-between gap-2">
                <button type="button" class="rounded-xl border border-emerald-200 bg-white px-4 py-2 text-xs font-black text-emerald-800 transition hover:bg-emerald-50" :disabled="!eitaaMessage.trim()"
                  @click="copyEitaaText">{{ copiedText ? '✓ کپی شد' : '⧉ کپی متن' }}</button>
                <span class="text-xs text-slate-400">{{ eitaaMessage.length }} / ۳۹۰۰</span>
              </div>
              </div>
            </div>
            <div v-if="pendingDispatch" class="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-900">
              {{ pendingDispatch.status === 'UNCERTAIN' ? 'نتیجه درخواست نامشخص است.' : 'درخواست ارسال توسط ایتایار پذیرفته شد.' }} لطفاً پیام را در گروه بررسی کنید.
              <div class="mt-3 flex flex-wrap gap-2">
                <button type="button" class="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" :disabled="eitaaBusy" @click="confirmEitaa(true)">✓ تأیید صدور در ایتا</button>
                <button type="button" class="rounded-xl border border-amber-300 bg-white px-4 py-2 text-sm font-bold text-amber-900 disabled:opacity-50" :disabled="eitaaBusy" @click="confirmEitaa(false)">در ایتا ارسال نشده است</button>
              </div>
            </div>
            <button v-else type="button" class="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-l from-[#0a7662] to-[#095847] px-5 py-3 text-sm font-black text-white shadow-[0_8px_20px_-8px_rgba(4,120,87,0.75)] transition hover:brightness-110 disabled:opacity-50" :disabled="eitaaBusy || previewLoading || !eitaaPreview || (sendMode === 'TEXT' && !eitaaMessage.trim())" @click="sendEitaa">
              {{ eitaaBusy ? 'در حال ارسال...' : (invoice?.eitaa_issued_at ? 'ارسال مجدد در ایتا' : 'ارسال به ایتا') }}
            </button>
            <button v-if="eitaaPreview && !invoice?.eitaa_issued_at" type="button"
              class="mr-2 mt-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-600 disabled:opacity-50" :disabled="eitaaBusy"
              @click="manualConfirmPending = true">صدور دستی</button>
            <div v-if="manualConfirmPending" class="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-7 text-emerald-900">
              فاکتور را در گروه ایتا بررسی کرده‌اید و صدور دستی آن را تأیید می‌کنید؟
              <div class="mt-3 flex gap-2">
                <button type="button" class="app-button-primary" :disabled="eitaaBusy" @click="confirmManualEitaa">تأیید صدور دستی</button>
                <button type="button" class="app-button-secondary" :disabled="eitaaBusy" @click="manualConfirmPending = false">انصراف</button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { deliveryListService } from '../../modules/delivery-lists/api/deliveryList.service';
import { getApiErrorMessage } from '../../utils/apiError';
import CustomSelect from '../CustomSelect.vue';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  invoice: { type: Object, default: null },
  listId: { type: [Number, String], default: null }
});

const emit = defineEmits(['close', 'eitaa-updated', 'edit-invoice']);
const eitaaPreview = ref(null);
const sendMode = ref('TEXT');
const salutation = ref('MR');
const eitaaMessage = ref('');
const fileFormat = ref('PDF');
const selectTriggerClass = 'h-12 rounded-2xl border border-emerald-100 bg-white px-4 text-sm font-bold text-slate-800 shadow-sm transition hover:border-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500 disabled:opacity-50';
const sendModeOptions = [{ value: 'TEXT', label: 'فاکتور متنی' }, { value: 'IMAGE', label: 'فایل فاکتور' }];
const salutationOptions = [{ value: 'MR', label: 'آقا' }, { value: 'MS', label: 'خانم' }];
const fileFormatOptions = [{ value: 'PDF', label: 'PDF · بدون افت کیفیت' }, { value: 'PNG', label: 'PNG · ۳۰۰ DPI' }, { value: 'JPEG', label: 'JPEG · ۳۰۰ DPI' }];
const fileUrl = computed(() => eitaaPreview.value?.file_base64
  ? `data:${eitaaPreview.value.file_mime};base64,${eitaaPreview.value.file_base64}` : '');
const captionText = computed(() => eitaaPreview.value?.caption?.replace(
  /فاکتور (آقای|خانم) «/u,
  `فاکتور ${salutation.value === 'MS' ? 'خانم' : 'آقای'} «`
) || '');
const previewLoading = ref(false);
const eitaaBusy = ref(false);
const eitaaError = ref('');
const copiedText = ref(false);
const manualConfirmPending = ref(false);
const pendingDispatch = computed(() => ['SENDING', 'AWAITING_CONFIRMATION', 'UNCERTAIN'].includes(eitaaPreview.value?.dispatch?.status)
  ? eitaaPreview.value.dispatch : null);
let previewRequest = 0;

async function loadEitaaPreview(resetText = false) {
  if (!props.isOpen || !props.listId || !props.invoice?.id) return;
  const request = ++previewRequest;
  previewLoading.value = true;
  eitaaError.value = '';
  try {
    const preview = (await deliveryListService.previewEitaaInvoice(
      props.listId, props.invoice.id, sendMode.value, salutation.value, fileFormat.value
    )).data;
    if (request !== previewRequest) return;
    eitaaPreview.value = preview;
    if (resetText || !eitaaMessage.value) eitaaMessage.value = withSalutation(preview.text);
    eitaaError.value = eitaaPreview.value.dispatch?.error_message || '';
  } catch (error) {
    if (request !== previewRequest) return;
    eitaaPreview.value = null;
    eitaaError.value = getApiErrorMessage(error, 'پیش‌نمایش فاکتور آماده نشد');
  } finally { if (request === previewRequest) previewLoading.value = false; }
}

async function sendEitaa() {
  if (eitaaBusy.value || pendingDispatch.value) return;
  eitaaBusy.value = true;
  eitaaError.value = '';
  try {
    const result = (await deliveryListService.sendEitaaInvoice(
      props.listId, props.invoice.id, sendMode.value, salutation.value,
      sendMode.value === 'IMAGE' ? undefined : eitaaMessage.value, fileFormat.value
    )).data;
    await loadEitaaPreview();
    if (result.error) eitaaError.value = result.error;
  } catch (error) { eitaaError.value = getApiErrorMessage(error, 'ارسال فاکتور انجام نشد'); }
  finally { eitaaBusy.value = false; }
}

function withSalutation(message) {
  return String(message || '').replace(/^(🧾 تجهیزات )(آقای|خانم)(?= «)/u,
    `$1${salutation.value === 'MS' ? 'خانم' : 'آقای'}`);
}

async function copyEitaaText() {
  try {
    await navigator.clipboard.writeText(eitaaMessage.value);
    copiedText.value = true;
  } catch (_error) {
    eitaaError.value = 'کپی خودکار انجام نشد؛ متن را از کادر بالا انتخاب و کپی کنید.';
  }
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

watch([() => props.isOpen, () => props.invoice?.id], () => {
  eitaaPreview.value = null;
  eitaaMessage.value = '';
  salutation.value = 'MR';
  sendMode.value = 'TEXT';
  fileFormat.value = 'PDF';
  manualConfirmPending.value = false;
  if (props.isOpen) void loadEitaaPreview(true);
});

watch([sendMode, fileFormat], () => {
  eitaaPreview.value = null;
  if (props.isOpen) void loadEitaaPreview();
});

watch(salutation, () => {
  eitaaMessage.value = withSalutation(eitaaMessage.value);
  copiedText.value = false;
});

watch(eitaaMessage, () => { copiedText.value = false; });


</script>
