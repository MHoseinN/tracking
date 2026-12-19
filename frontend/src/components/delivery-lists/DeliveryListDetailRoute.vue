<template>
  <div>
    <AppRouteHeader>
      <button v-if="list?.status === 'DRAFT'" type="button"
        class="app-button-primary w-full bg-emerald-600 hover:bg-emerald-700"
        @click="requestFinalizeDelivery">ثبت نهایی تحویل</button>
      <button v-if="list && list.status !== 'DRAFT' && (!list.invoices?.length || list.proforma)" type="button" class="app-button-secondary w-full border-violet-300 text-violet-700"
        :disabled="loadingProforma" @click="openProforma">
        {{ loadingProforma ? 'در حال آماده‌سازی...' : (list.proforma ? 'مشاهده پیش‌فاکتور' : 'ساخت پیش‌فاکتور') }}
      </button>
      <button v-if="canRecordReturn" type="button" class="app-button-primary w-full bg-emerald-600 hover:bg-emerald-700"
        @click="requestReturnEntry">ثبت برگشت اقلام</button>
      <button v-if="canIssueInvoice" type="button" class="app-button-primary w-full"
        :disabled="loadingInvoicePreview" @click="openInvoiceModal">{{ loadingInvoicePreview ? 'در حال آماده‌سازی...' : 'بررسی و صدور فاکتور' }}</button>
      <button v-if="historyEntries.length" type="button" class="app-button-secondary w-full"
        @click="showHistoryModal = true">تاریخچه لیست</button>
      <button type="button" class="app-button-primary w-full bg-amber-600 hover:bg-amber-700"
        :disabled="loadingSettlement" @click="openSettlement">
        {{ loadingSettlement ? 'در حال دریافت...' : 'پرداخت و تسویه' }}
      </button>
      <button v-if="list?.invoices?.length" type="button" class="app-button-secondary w-full" @click="scrollToInvoices">فاکتورها</button>
      <button type="button" class="app-button-secondary w-full" @click="router.push('/lists')">بازگشت</button>
    </AppRouteHeader>

    <AppContentState v-if="loading" loading message="در حال دریافت جزئیات لیست..." />

    <div v-else-if="list" class="space-y-5">
      <DeliveryListDraftEditorRoute
        ref="editorRef"
        embedded
        :initial-list="list"
        @saved="handleEmbeddedListSaved"
        @finalized="handleEmbeddedListSaved"
      />

      <section class="app-panel flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 text-xs font-semibold text-slate-500" aria-label="مسئولان تحویل و دریافت لیست">
        <span>تحویل‌دهنده: <strong class="text-slate-800">{{ list.delivered_by_name || 'هنوز تحویل ثبت نشده' }}</strong></span>
        <span>دریافت‌کننده: <strong class="text-slate-800">{{ returnReceiverNames }}</strong></span>
      </section>

      <section v-if="list.invoices?.length" ref="invoiceSectionRef" class="app-panel scroll-mt-6 overflow-hidden">
        <div class="border-b border-slate-300 p-5"><h3 class="text-base font-black text-slate-800">فاکتورهای صادرشده این لیست</h3></div>
        <div class="p-5">
          <table class="w-full table-fixed border-collapse border border-slate-300">
            <thead class="bg-slate-100"><tr><th v-for="heading in ['شماره فاکتور','نوع','تاریخ صدور','مبلغ نهایی','وضعیت ارسال','عملیات']" :key="heading" class="border border-slate-300 px-3 py-3 text-right text-xs">{{ heading }}</th></tr></thead>
            <tbody><tr v-for="invoice in list.invoices" :key="invoice.id">
              <td class="border border-slate-300 px-3 py-3 font-bold text-indigo-700">{{ invoice.invoice_number }}</td>
              <td class="border border-slate-300 px-3 py-3">{{ invoice.invoice_type === 'PRIMARY' ? 'اصلی' : 'تکمیلی' }}</td>
              <td class="border border-slate-300 px-3 py-3">{{ formatDateTime(invoice.issued_at) }}</td>
              <td class="border border-slate-300 px-3 py-3 font-black">{{ formatCurrency(invoice.final_amount_toman) }}</td>
              <td class="border border-slate-300 px-3 py-3">
                <button type="button" class="app-badge cursor-pointer"
                  :class="invoiceSendStatusMeta(invoice.send_status).className"
                  :disabled="loadingSendInvoiceId === invoice.id" @click="openInvoiceSend(invoice)">
                  {{ loadingSendInvoiceId === invoice.id ? 'در حال دریافت...' : invoiceSendStatusMeta(invoice.send_status).label }}
                </button>
              </td>
              <td class="border border-slate-300 px-3 py-3"><button type="button" class="app-button-secondary whitespace-nowrap px-3 py-2 text-xs" :disabled="openingInvoiceId === invoice.id" @click="openIssuedInvoice(invoice)">{{ openingInvoiceId === invoice.id ? 'در حال آماده‌سازی...' : 'مشاهده و ویرایش' }}</button></td>
            </tr></tbody>
          </table>
        </div>
      </section>

    </div>

    <AppModal title="تاریخچه لیست" description="عملیات لیست، فاکتورها و پرداخت‌ها به ترتیب زمان" size="lg"
      :is-open="showHistoryModal" @close="showHistoryModal = false">
      <div class="divide-y divide-slate-100">
        <article v-for="entry in historyEntries" :key="entry.id"
          class="grid gap-3 py-4 md:grid-cols-[8rem_minmax(0,1fr)_8rem]">
          <div class="min-w-0">
            <strong class="block truncate text-sm text-slate-800">{{ entry.actor_name }}</strong>
            <span class="mt-1 inline-flex rounded-md bg-teal-50 px-2 py-1 text-[11px] font-bold text-teal-700">
              {{ roleLabel(entry.actor_role) }}
            </span>
          </div>
          <div>
            <strong class="mb-2 block text-sm text-slate-800">{{ historyActionLabel(entry.action) }}</strong>
            <ul class="space-y-2">
              <li v-for="change in historyChanges(entry)" :key="change"
                class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold leading-6 text-slate-700">
                {{ change }}
              </li>
            </ul>
            <button v-if="entry.return_event_id && entry.return_event && entry.action === 'RECORD_RETURN'"
              type="button" class="mt-2 text-xs font-bold text-teal-700 underline"
              @click="editHistoryReturn(entry.return_event_id)">اصلاح برگشت و سلامت اقلام</button>
          </div>
          <time class="text-xs font-semibold text-slate-500 md:text-left">{{ formatAuditDateTime(entry.created_at) }}</time>
        </article>
      </div>
    </AppModal>

    <DeliveryInvoiceIssueModal :is-open="showInvoiceModal" :preview="invoicePreview" :saving="issuingInvoice"
      @close="showInvoiceModal = false" @issue="handleIssueInvoice" @exclude="handleExcludeInvoiceItems" />
    <DeliveryProformaPreviewModal :is-open="showProformaModal" :list-number="list?.list_number"
      :pdf-url="proformaPdfUrl" :loading="loadingProforma" :downloading="downloadingProforma"
      @close="closeProforma" @download="downloadPreparedProforma" />
    <DeliveryInvoicePreviewModal :is-open="showIssuedInvoiceModal" :invoice="selectedInvoice"
      :available-lines="invoicePreview?.lines || []"
      :pdf-url="invoicePdfUrl" :saving="editingInvoice" :loading-pdf="loadingInvoicePdf"
      :downloading="Boolean(downloadingInvoiceId)" @close="closeIssuedInvoiceModal"
      @save="handleUpdateIssuedInvoice($event, false)" @save-download="handleUpdateIssuedInvoice($event, true)"
      @download="downloadPreparedInvoice" />
    <DeliveryInvoiceSendModal :is-open="showInvoiceSendModal" :invoice="sendInvoice" :list-id="list?.id"
      :saving="updatingSendStatus" @close="closeInvoiceSendModal"
      @save="handleInvoiceSend" @eitaa-updated="handleEitaaUpdated" @request-unsent="invoiceToResetSend = sendInvoice" />
    <DeliverySettlementModal :is-open="showSettlementModal" :summary="settlementSummary" :saving="settlementSaving"
      @close="showSettlementModal = false" @record="handleRecordPayment" @void="handleVoidPayment" />
    <ConfirmModal :is-open="Boolean(invoiceToResetSend)" title="لغو وضعیت ارسال فاکتور"
      :message="`فاکتور ${invoiceToResetSend?.invoice_number || ''} دوباره به وضعیت «ارسال‌نشده» برگردد؟ این عملیات در تاریخچه ثبت می‌شود.`"
      :loading="updatingSendStatus" confirm-text="بله، ارسال‌نشده شود" loading-text="در حال ثبت..."
      @confirm="confirmResetInvoiceSend" @cancel="invoiceToResetSend = null" />
  </div>
</template>

<script setup>
import AppRouteHeader from '../ui/AppRouteHeader.vue';
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useToast } from 'vue-toastification';
import AppContentState from '../AppContentState.vue';
import ConfirmModal from '../ConfirmModal.vue';
import AppModal from '../ui/AppModal.vue';
import DeliveryInvoiceIssueModal from './DeliveryInvoiceIssueModal.vue';
import DeliveryProformaPreviewModal from './DeliveryProformaPreviewModal.vue';
import DeliveryInvoicePreviewModal from './DeliveryInvoicePreviewModal.vue';
import DeliveryInvoiceSendModal from './DeliveryInvoiceSendModal.vue';
import DeliverySettlementModal from './DeliverySettlementModal.vue';
import DeliveryListDraftEditorRoute from './DeliveryListDraftEditorRoute.vue';
import { useDeliveryListStore } from '../../stores/deliveryListStore';
import { toPersianDate } from '../../utils/dateConverter';

const route = useRoute();
const router = useRouter();
const toast = useToast();
const listStore = useDeliveryListStore();
const list = ref(null);
const invoiceSectionRef = ref(null);
const editorRef = ref(null);

function scrollToInvoices() {
  invoiceSectionRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
const loading = ref(true);
const loadingInvoicePreview = ref(false);
const issuingInvoice = ref(false);
const showInvoiceModal = ref(false);
const showHistoryModal = ref(false);
const invoicePreview = ref(null);
const loadingSettlement = ref(false);
const settlementSaving = ref(false);
const showSettlementModal = ref(false);
const settlementSummary = ref(null);
const downloadingInvoiceId = ref(null);
const openingInvoiceId = ref(null);
const loadingInvoicePdf = ref(false);
const editingInvoice = ref(false);
const showIssuedInvoiceModal = ref(false);
const selectedInvoice = ref(null);
const invoicePdfBlob = ref(null);
const invoicePdfUrl = ref('');
const showInvoiceSendModal = ref(false);
const sendInvoice = ref(null);
const loadingSendInvoiceId = ref(null);
const updatingSendStatus = ref(false);
const invoiceToResetSend = ref(null);
const showProformaModal = ref(false);
const loadingProforma = ref(false);
const downloadingProforma = ref(false);
const proformaPdfBlob = ref(null);
const proformaPdfUrl = ref('');

const canRecordReturn = computed(() => (
  ['DELIVERED', 'REMAINING', 'NEEDS_FOLLOW_UP'].includes(list.value?.status)
  && (list.value?.items || []).some((item) => Number(item.remaining_quantity) > 0)
));
const returnRows = computed(() => (list.value?.return_events || []).flatMap((event) => (
  event.items.map((item) => ({ ...item, returned_at: event.returned_at, received_by_name: event.received_by_name }))
)));
const pendingInvoiceCount = computed(() => returnRows.value.filter((item) =>
  !item.rental_invoice_id && !item.invoice_excluded_at).length);
const returnReceiverNames = computed(() => {
  const names = (list.value?.return_events || [])
    .map((event) => event.received_by_name)
    .filter(Boolean);
  return [...new Set(names)].join('، ') || 'هنوز برگشتی ثبت نشده';
});
const canIssueInvoice = computed(() => pendingInvoiceCount.value > 0);
const historyEntries = computed(() => (list.value?.activity_history || [])
  .filter((entry) => historyChanges(entry).length > 0));

onMounted(async () => {
  try { list.value = await listStore.fetchDraft(route.params.id); }
  catch (_error) { toast.error(listStore.error); router.replace('/lists'); }
  finally { loading.value = false; }
});

onBeforeUnmount(() => {
  releaseInvoicePdfUrl();
  releaseProformaPdfUrl();
});

function handleEmbeddedListSaved(updatedList) {
  if (updatedList) list.value = updatedList;
}

function requestFinalizeDelivery() {
  editorRef.value?.openFinalizeConfirm();
}

function requestReturnEntry() {
  editorRef.value?.openReturnEntry();
}

async function editHistoryReturn(eventId) {
  showHistoryModal.value = false;
  await nextTick();
  editorRef.value?.openReturnEventEditorById(eventId);
}

async function openProforma() {
  if (loadingProforma.value || !list.value || list.value.status === 'DRAFT') return;
  showProformaModal.value = true;
  loadingProforma.value = true;
  if (!list.value.proforma) {
    const prepared = await listStore.prepareProforma(list.value.id);
    if (!prepared.success) {
      loadingProforma.value = false;
      showProformaModal.value = false;
      return toast.error(prepared.message);
    }
    list.value = prepared.data;
  }
  const result = await listStore.downloadProformaPdf(list.value.id);
  loadingProforma.value = false;
  if (!result.success) {
    showProformaModal.value = false;
    return toast.error(result.message);
  }
  releaseProformaPdfUrl();
  proformaPdfBlob.value = result.data;
  proformaPdfUrl.value = URL.createObjectURL(result.data);
}

function closeProforma() {
  if (loadingProforma.value) return;
  showProformaModal.value = false;
  releaseProformaPdfUrl();
}

function releaseProformaPdfUrl() {
  if (proformaPdfUrl.value) URL.revokeObjectURL(proformaPdfUrl.value);
  proformaPdfUrl.value = '';
  proformaPdfBlob.value = null;
}

function downloadPreparedProforma() {
  if (downloadingProforma.value || !proformaPdfBlob.value) return;
  downloadingProforma.value = true;
  const url = URL.createObjectURL(proformaPdfBlob.value);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `proforma-${list.value.list_number}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  downloadingProforma.value = false;
  toast.success('فایل PDF پیش‌فاکتور دانلود شد');
}

async function openInvoiceModal() {
  if (loadingInvoicePreview.value) return;
  loadingInvoicePreview.value = true;
  const result = await listStore.getInvoicePreview(list.value.id);
  loadingInvoicePreview.value = false;
  if (!result.success) return toast.error(result.message);
  invoicePreview.value = result.data;
  showInvoiceModal.value = true;
}

async function handleIssueInvoice(payload) {
  if (issuingInvoice.value) return;
  issuingInvoice.value = true;
  const result = await listStore.issueInvoice(list.value.id, payload);
  issuingInvoice.value = false;
  if (!result.success) return toast.error(result.message);
  list.value = result.data.list;
  showInvoiceModal.value = false;
  toast.success(`فاکتور ${result.data.invoice.invoice_number} صادر شد`);
  await openInvoiceSend(result.data.invoice);
}

async function handleExcludeInvoiceItems(ids) {
  if (issuingInvoice.value) return;
  issuingInvoice.value = true;
  const result = await listStore.excludeInvoiceItems(list.value.id, ids);
  issuingInvoice.value = false;
  if (!result.success) return toast.error(result.message);
  list.value = result.data.list;
  showInvoiceModal.value = false;
  toast.success('اقلام بدون هزینه ثبت شدند و در سابقه برگشت باقی ماندند');
}

async function openSettlement() {
  if (loadingSettlement.value) return;
  loadingSettlement.value = true;
  const result = await listStore.getSettlement(list.value.id);
  loadingSettlement.value = false;
  if (!result.success) return toast.error(result.message);
  settlementSummary.value = result.data;
  showSettlementModal.value = true;
}

async function handleRecordPayment(payload) {
  if (settlementSaving.value) return;
  settlementSaving.value = true;
  const result = await listStore.recordPayment(list.value.id, payload);
  settlementSaving.value = false;
  if (!result.success) return toast.error(result.message);
  settlementSummary.value = result.data;
  list.value.settlement_status = result.data.list.settlement_status;
  toast.success('پرداخت ثبت شد');
}

async function handleVoidPayment(paymentId) {
  if (settlementSaving.value) return;
  settlementSaving.value = true;
  const result = await listStore.voidPayment(list.value.id, paymentId);
  settlementSaving.value = false;
  if (!result.success) return toast.error(result.message);
  settlementSummary.value = result.data;
  list.value.settlement_status = result.data.list.settlement_status;
  toast.success('پرداخت باطل شد و وضعیت تسویه دوباره محاسبه شد');
}

async function openIssuedInvoice(invoice) {
  if (openingInvoiceId.value) return;
  openingInvoiceId.value = invoice.id;
  loadingInvoicePdf.value = true;
  const [detailResult, pdfResult, previewResult] = await Promise.all([
    listStore.getInvoice(list.value.id, invoice.id),
    listStore.downloadInvoicePdf(list.value.id, invoice.id),
    listStore.getInvoicePreview(list.value.id)
  ]);
  openingInvoiceId.value = null;
  loadingInvoicePdf.value = false;
  if (!detailResult.success) return toast.error(detailResult.message);
  selectedInvoice.value = detailResult.data;
  invoicePreview.value = previewResult.success ? previewResult.data : null;
  if (pdfResult.success) setInvoicePdfBlob(pdfResult.data);
  else {
    releaseInvoicePdfUrl();
    toast.error(pdfResult.message);
  }
  showIssuedInvoiceModal.value = true;
}

async function handleUpdateIssuedInvoice(payload, downloadAfter) {
  if (editingInvoice.value || !selectedInvoice.value) return;
  editingInvoice.value = true;
  const result = await listStore.updateInvoice(list.value.id, selectedInvoice.value.id, payload);
  editingInvoice.value = false;
  if (!result.success) return toast.error(result.message);
  list.value = result.data.list;
  selectedInvoice.value = result.data.invoice;
  const previewResult = await listStore.getInvoicePreview(list.value.id);
  invoicePreview.value = previewResult.success ? previewResult.data : null;
  toast.success('تغییرات فاکتور ذخیره شد');
  const refreshed = await refreshInvoicePdf();
  if (downloadAfter && refreshed) await downloadPreparedInvoice();
}

async function openInvoiceSend(invoice) {
  if (loadingSendInvoiceId.value) return;
  loadingSendInvoiceId.value = invoice.id;
  const result = await listStore.getInvoice(list.value.id, invoice.id);
  loadingSendInvoiceId.value = null;
  if (!result.success) return toast.error(result.message);
  sendInvoice.value = result.data;
  showInvoiceSendModal.value = true;
}

async function handleInvoiceSend(payload) {
  if (updatingSendStatus.value || !sendInvoice.value) return;
  updatingSendStatus.value = true;
  const result = await listStore.updateInvoiceSendStatus(list.value.id, sendInvoice.value.id, payload);
  updatingSendStatus.value = false;
  if (!result.success) return toast.error(result.message);
  list.value = result.data.list;
  sendInvoice.value = result.data.invoice;
  toast.success('ارسال فاکتور ثبت شد');
}

function handleEitaaUpdated(result) {
  list.value = result.list;
  sendInvoice.value = result.invoice;
  toast.success(result.invoice.send_status === 'SENT' ? 'ارسال فاکتور تأیید شد' : 'نتیجه ارسال ثبت شد');
}

async function confirmResetInvoiceSend() {
  if (updatingSendStatus.value || !invoiceToResetSend.value) return;
  updatingSendStatus.value = true;
  const result = await listStore.updateInvoiceSendStatus(list.value.id, invoiceToResetSend.value.id, {
    send_status: 'NOT_SENT',
    channel: 'MANUAL',
    sent_at: new Date().toISOString(),
    notes: 'وضعیت ارسال با تأیید کاربر لغو شد'
  });
  updatingSendStatus.value = false;
  if (!result.success) return toast.error(result.message);
  list.value = result.data.list;
  sendInvoice.value = result.data.invoice;
  invoiceToResetSend.value = null;
  toast.success('فاکتور به وضعیت ارسال‌نشده برگشت');
}

function closeInvoiceSendModal() {
  if (updatingSendStatus.value) return;
  showInvoiceSendModal.value = false;
  sendInvoice.value = null;
  invoiceToResetSend.value = null;
}

async function refreshInvoicePdf() {
  if (!selectedInvoice.value || loadingInvoicePdf.value) return false;
  loadingInvoicePdf.value = true;
  const result = await listStore.downloadInvoicePdf(list.value.id, selectedInvoice.value.id);
  loadingInvoicePdf.value = false;
  if (!result.success) {
    toast.error(result.message);
    return false;
  }
  setInvoicePdfBlob(result.data);
  return true;
}

async function downloadPreparedInvoice() {
  if (downloadingInvoiceId.value || !selectedInvoice.value) return;
  if (!invoicePdfBlob.value && !(await refreshInvoicePdf())) return;
  downloadingInvoiceId.value = selectedInvoice.value.id;
  const url = URL.createObjectURL(invoicePdfBlob.value);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `invoice-${selectedInvoice.value.invoice_number}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  downloadingInvoiceId.value = null;
  toast.success('فایل PDF فاکتور دانلود شد');
}

function setInvoicePdfBlob(blob) {
  releaseInvoicePdfUrl();
  invoicePdfBlob.value = blob;
  invoicePdfUrl.value = URL.createObjectURL(blob);
}

function releaseInvoicePdfUrl() {
  if (invoicePdfUrl.value) URL.revokeObjectURL(invoicePdfUrl.value);
  invoicePdfUrl.value = '';
  invoicePdfBlob.value = null;
}

function closeIssuedInvoiceModal() {
  showIssuedInvoiceModal.value = false;
  selectedInvoice.value = null;
  releaseInvoicePdfUrl();
}

function invoiceSendStatusMeta(status) {
  return {
    NOT_SENT: { label: 'ارسال‌نشده', className: 'bg-rose-100 text-rose-700' },
    PARTIALLY_SENT: { label: 'ارسال جزئی', className: 'bg-amber-100 text-amber-700' },
    SENT: { label: 'ارسال‌شده', className: 'bg-cyan-100 text-cyan-700' }
  }[status] || { label: 'ارسال‌نشده', className: 'bg-slate-100 text-slate-600' };
}

function roleLabel(role) {
  return role === 'MANAGER' ? 'مدیر' : 'ادمین';
}

function historyActionLabel(action) {
  return {
    CREATE_DELIVERY_LIST: 'ایجاد لیست',
    PREPARE_PROFORMA: 'آماده‌سازی پیش‌فاکتور',
    EXCLUDE_INVOICE_ITEMS: 'ثبت اقلام بدون هزینه',
    FINALIZE_DELIVERY: 'ثبت تحویل لیست',
    UPDATE_DELIVERY_LIST: 'ویرایش اطلاعات لیست',
    RECORD_RETURN: 'ثبت دریافت اقلام',
    UPDATE_RETURN_EVENT: 'اصلاح برگشت و وضعیت سلامت',
    ISSUE_INVOICE: 'صدور فاکتور',
    UPDATE_INVOICE: 'ویرایش فاکتور',
    RECALCULATE_NIGHT_BEFORE: 'اصلاح مبلغ فاکتور',
    MARK_INVOICE_SENT: 'تأیید ارسال فاکتور',
    MARK_INVOICE_NOT_SENT: 'لغو وضعیت ارسال فاکتور',
    EITAA_SEND_ATTEMPT: 'تلاش برای ارسال به ایتا',
    EITAA_SEND_REJECTED: 'تأیید ارسال‌نشدن در ایتا',
    RECORD_PAYMENT: 'ثبت پرداخت',
    VOID_PAYMENT: 'ابطال پرداخت'
  }[action] || 'تغییر لیست';
}

function returnItemName(item, entry) {
  return item.product_name_snapshot || entry.return_event?.items?.find((row) =>
    Number(row.id) === Number(item.id))?.product_name_snapshot || 'محصول';
}

function historyChanges(entry) {
  const before = entry.before || {};
  const after = entry.after || {};
  const invoiceName = entry.invoice_number || after.invoice_number || '—';
  if (entry.action === 'CREATE_DELIVERY_LIST') return ['پیش‌نویس لیست ایجاد شد.'];
  if (entry.action === 'ISSUE_INVOICE') return [
    `فاکتور ${invoiceName} صادر شد؛ مبلغ ${formatCurrency(after.final_amount_toman)}${after.issued_at ? `؛ تاریخ صدور: ${formatAuditDateTime(after.issued_at)}` : ''}.`
  ];
  if (entry.action === 'UPDATE_INVOICE' || entry.action === 'RECALCULATE_NIGHT_BEFORE') return [
    `فاکتور ${invoiceName}: مبلغ ${formatCurrency(before.final_amount_toman)} ← ${formatCurrency(after.final_amount_toman)}`
  ];
  if (entry.action === 'MARK_INVOICE_SENT') return [`فاکتور ${invoiceName} ارسال‌شده تأیید شد${after.sent_at ? `؛ زمان ارسال: ${formatAuditDateTime(after.sent_at)}` : ''}.`];
  if (entry.action === 'MARK_INVOICE_NOT_SENT') return [`وضعیت ارسال فاکتور ${invoiceName} به ارسال‌نشده برگشت.`];
  if (entry.action === 'EITAA_SEND_ATTEMPT') return [`فاکتور ${invoiceName}: ${after.status === 'FAILED' ? 'ارسال ناموفق بود' : 'در انتظار بررسی پیام در گروه ایتا'}.`];
  if (entry.action === 'EITAA_SEND_REJECTED') return [`فاکتور ${invoiceName} در گروه ایتا پیدا نشد و ارسال‌نشده تأیید شد.`];
  if (entry.action === 'RECORD_PAYMENT') return [`پرداخت ${formatCurrency(after.amount_toman)} ثبت شد${after.paid_at ? `؛ تاریخ پرداخت: ${formatAuditDateTime(after.paid_at)}` : ''}.`];
  if (entry.action === 'VOID_PAYMENT') return [`پرداخت ${formatCurrency(before.amount_toman)} باطل شد.`];
  if (entry.action === 'PREPARE_PROFORMA') return ['پیش‌فاکتور برای این لیست آماده شد.'];
  if (entry.action === 'EXCLUDE_INVOICE_ITEMS') return ['بعضی اقلام برگشتی بدون هزینه ثبت شدند.'];
  if (entry.action === 'FINALIZE_DELIVERY') {
    const lines = [`لیست ${after.list_number || ''} برای ${after.customer_name || list.value?.customer_name || 'مشتری'} تحویل شد.`];
    if (after.recipient_name) lines.push(`تحویل‌گیرنده: ${after.recipient_name}`);
    if (after.delivered_at) lines.push(`زمان تحویل: ${formatDateTime(after.delivered_at)}`);
    if (after.items?.length) after.items.forEach((item) => lines.push(
      `${item.product_name_snapshot}: ${formatNumber(item.delivered_quantity)} عدد تحویل شد`
    ));
    else lines.push('تعداد اولیه اقلام در این سابقه قدیمی ثبت نشده است.');
    return lines;
  }
  if (entry.action === 'RECORD_RETURN') {
    const lines = [`زمان برگشت: ${formatDateTime(after.returned_at)}`];
    const items = after.items?.length ? after.items : entry.return_event?.items || [];
    items.forEach((item) => lines.push(
      `${returnItemName(item, entry)}: ${formatNumber(Number(item.healthy_quantity) + Number(item.damaged_quantity))} عدد دریافت شد${Number(item.damaged_quantity) ? `، ${formatNumber(item.damaged_quantity)} عدد خسارتی` : ''}`
    ));
    if (!after.items?.length && items.length) lines.push('جزئیات اقلام از وضعیت فعلی برگشت نمایش داده شده‌اند.');
    return lines;
  }
  if (entry.action === 'UPDATE_RETURN_EVENT') {
    const lines = [];
    if (before.returned_at !== after.returned_at) lines.push(
      `زمان برگشت: ${formatDateTime(before.returned_at)} ← ${formatDateTime(after.returned_at)}`
    );
    const beforeById = new Map((before.items || []).map((item) => [Number(item.id), item]));
    (after.items || []).forEach((item) => {
      const previous = beforeById.get(Number(item.id));
      if (!previous) return;
      const name = returnItemName(item, entry);
      const previousTotal = Number(previous.healthy_quantity) + Number(previous.damaged_quantity);
      const currentTotal = Number(item.healthy_quantity) + Number(item.damaged_quantity);
      if (previousTotal !== currentTotal) lines.push(
        `تعداد برگشتی ${name}: ${formatNumber(previousTotal)} ← ${formatNumber(currentTotal)}`
      );
      if (Number(previous.damaged_quantity) !== Number(item.damaged_quantity)) lines.push(
        `تعداد خسارتی ${name}: ${formatNumber(previous.damaged_quantity)} ← ${formatNumber(item.damaged_quantity)}`
      );
    });
    if (before.notes !== undefined && before.notes !== after.notes) lines.push(
      `توضیحات برگشت: ${before.notes || 'بدون توضیح'} ← ${after.notes || 'بدون توضیح'}`
    );
    return lines.length ? lines : ['وضعیت سلامت یا توضیحات این برگشت اصلاح شد؛ جزئیات قدیمی ثبت نشده است.'];
  }
  const itemChanges = (entry.item_changes || []).map((change) => {
    const name = `«${change.product_name || 'محصول'}»`;
    if (change.type === 'ADDED') return `${name} افزوده شد؛ تعداد ${formatNumber(change.quantity_after)}`;
    if (change.type === 'REMOVED') return `${name} حذف شد؛ تعداد قبلی ${formatNumber(change.quantity_before)}`;
    if (change.type === 'QUANTITY') return `تعداد ${name}: ${formatNumber(change.before)} ← ${formatNumber(change.after)}`;
    if (change.type === 'PRICE') return `قیمت روزانه ${name}: ${formatCurrency(change.before)} ← ${formatCurrency(change.after)}`;
    if (change.type === 'REMAINING_RETURN_AT') return `زمان برگشت مانده ${name}: ${formatDateTime(change.before)} ← ${formatDateTime(change.after)}`;
    if (change.type === 'NOTES') return `توضیحات ${name}: ${change.before || 'بدون توضیح'} ← ${change.after || 'بدون توضیح'}`;
    return null;
  }).filter(Boolean);
  const changes = (entry.changed_fields || []).flatMap((field) => {
    if (field === 'OWNER') return [`مشتری: ${before.customer_name || '—'} ← ${after.customer_name || '—'}`];
    if (field === 'RECIPIENT') return [`تحویل‌گیرنده: ${before.recipient_name || '—'} ← ${after.recipient_name || '—'}`];
    if (field === 'TOTAL_PRICE') return [`مبلغ لیست: ${formatCurrency(before.total_price_toman)} ← ${formatCurrency(after.total_price_toman)}`];
    if (field === 'DELIVERED_AT') return [`زمان تحویل: ${formatDateTime(before.delivered_at)} ← ${formatDateTime(after.delivered_at)}`];
    if (field === 'EXPECTED_RETURN_AT') return [`زمان تقریبی برگشت: ${formatDateTime(before.expected_return_at)} ← ${formatDateTime(after.expected_return_at)}`];
    if (field === 'ITEMS') return itemChanges.length ? [] : ['اقلام لیست تغییر کرده‌اند؛ جزئیات این ویرایش قدیمی ثبت نشده است.'];
    if (field === 'NIGHT_BEFORE') return before.night_before === undefined
      ? ['وضعیت «شب قبل» تغییر کرده است؛ مقدار قبلی ثبت نشده است.']
      : [`شب قبل: ${before.night_before ? 'فعال' : 'غیرفعال'} ← ${after.night_before ? 'فعال' : 'غیرفعال'}`];
    if (field === 'NOTES') return before.notes === undefined
      ? ['توضیحات لیست تغییر کرده است؛ متن قبلی ثبت نشده است.']
      : [`توضیحات لیست: ${before.notes || 'بدون توضیح'} ← ${after.notes || 'بدون توضیح'}`];
    return [];
  });
  return [...changes, ...itemChanges];
}

function formatNumber(value) { return Number(value || 0).toLocaleString('fa-IR'); }
function formatCurrency(value) { return `${formatNumber(value)} تومان`; }
function formatDateTime(value) {
  if (!value) return '—';
  const text = String(value);
  return `${toPersianDate(text.slice(0, 10))} - ${text.slice(11, 16)}`;
}

function formatAuditDateTime(value) {
  if (!value) return '—';
  const text = String(value).trim();
  // SQLite's CURRENT_TIMESTAMP stores UTC without a timezone suffix.
  const timestamp = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)
    ? `${text.replace(' ', 'T')}Z` : text;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return text;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date);
  const getPart = (type) => parts.find((part) => part.type === type)?.value;
  const localDate = `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
  return `${toPersianDate(localDate)} - ${getPart('hour')}:${getPart('minute')}`;
}
</script>

<style scoped>
table {
  table-layout: fixed;
}

th,
td {
  overflow-wrap: anywhere;
}

.app-badge {
  max-width: 100%;
  white-space: normal;
  text-align: center;
  line-height: 1.35;
}
</style>
