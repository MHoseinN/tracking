<template>
  <div>
    <AppRouteHeader>
      <template #title-suffix>
        <DeliveryListSaveIndicators v-if="list" :list-number="editorRef?.loadedListNumber || list.list_number"
          :status-text="editorRef?.saveStatusText || ''" :status-class="editorRef?.saveStatusClass || ''" />
      </template>
      <button v-if="list && list.status !== 'DRAFT'" type="button"
        class="detail-action detail-action--primary"
        :disabled="!editorRef?.hasUnsavedChanges || editorRef?.finalizing"
        @click="editorRef?.openFinalizeConfirm()">{{ editorRef?.finalizing ? 'در حال ذخیره...' : 'ذخیره' }}</button>
      <button v-if="list?.status === 'DRAFT'" type="button"
        class="detail-action detail-action--primary"
        @click="requestFinalizeDelivery">ثبت نهایی تحویل</button>
      <button v-if="canIssueInvoice" type="button" class="detail-action detail-action--primary"
        :disabled="loadingInvoicePreview" @click="openInvoiceModal">{{ loadingInvoicePreview ? 'در حال آماده‌سازی...' : 'ثبت فاکتور' }}</button>
      <button type="button" class="detail-action detail-action--payment"
        :disabled="loadingSettlement" @click="openSettlement()">
        {{ loadingSettlement ? 'در حال دریافت...' : 'پرداخت' }}
      </button>
      <button v-if="list?.invoices?.length" type="button" class="detail-action detail-action--quiet" @click="scrollToInvoices">فاکتورها</button>
      <button v-if="historyEntries.length" type="button" class="detail-action detail-action--quiet"
        @click="showHistoryModal = true">تاریخچه</button>
      <button v-if="list && list.status !== 'DRAFT' && (!list.invoices?.length || list.proforma)" type="button" class="detail-action detail-action--quiet"
        :disabled="loadingProforma" @click="openProforma">
        {{ loadingProforma ? 'در حال آماده‌سازی...' : (list.proforma ? 'پیش‌فاکتور' : 'ساخت پیش‌فاکتور') }}
      </button>
      <button type="button" class="detail-action detail-action--back" @click="goBack('/lists')">بازگشت</button>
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

      <section v-if="list.invoices?.length" ref="invoiceSectionRef" class="app-panel scroll-mt-6 overflow-hidden">
        <div class="invoice-panel-heading"><div><h3>فاکتورهای ثبت‌شده لیست</h3></div><span class="invoice-count">{{ formatNumber(list.invoices.length) }} فاکتور</span></div>
        <div class="invoice-table-wrap">
          <table class="invoice-table">
            <thead><tr><th v-for="heading in ['شماره فاکتور','شماره رزرو','فاکتور','تاریخ ثبت','مبلغ نهایی','فاکتور  ','ارسال به مشتری','تسویه / پرداخت','عملیات']" :key="heading">{{ heading }}</th></tr></thead>
            <tbody><tr v-for="invoice in list.invoices" :key="invoice.id">
              <td><strong class="invoice-number">{{ invoice.invoice_number }}</strong></td>
              <td><span class="invoice-reservation-number">{{ list.list_number || '—' }}</span></td>
              <td><span class="invoice-type">{{ invoice.invoice_type === 'PRIMARY' ? 'اصلی' : 'پیوست' }}</span></td>
              <td class="invoice-date">{{ formatDateTime(invoice.issued_at) }}</td>
              <td><strong class="invoice-amount">{{ formatCurrency(invoice.final_amount_toman) }}</strong></td>
              <td><button type="button" class="invoice-issue-status" :class="invoice.eitaa_issued_at ? 'invoice-issue-status--done' : 'invoice-issue-status--pending'"
                :disabled="loadingEitaaInvoiceId === invoice.id" :aria-label="`صدور فاکتور ${invoice.invoice_number} در ایتا`"
                @click="openInvoiceEitaa(invoice)"><span class="invoice-status-dot"></span>{{ loadingEitaaInvoiceId === invoice.id ? 'در حال دریافت...' : (invoice.eitaa_issued_at ? 'صادرشده' : 'در انتظار صدور') }}</button></td>
              <td>
                <button type="button" class="invoice-send-status"
                  :class="invoiceSendStatusMeta(invoice.send_status).className"
                  :disabled="loadingSendInvoiceId === invoice.id" @click="openInvoiceSend(invoice)">
                  {{ loadingSendInvoiceId === invoice.id ? 'در حال دریافت...' : invoiceSendStatusMeta(invoice.send_status).label }}
                </button>
              </td>
              <td><button type="button" class="invoice-settlement-status"
                :class="`invoice-settlement-status--${(invoice.settlement_status || 'UNPAID').toLowerCase()}`"
                :disabled="loadingSettlement" :aria-label="`پرداخت و تسویه فاکتور ${invoice.invoice_number}`"
                @click="openSettlement(invoice)">{{ loadingSettlement && settlementInvoice?.id === invoice.id ? 'در حال دریافت...' : settlementStatusLabel(invoice.settlement_status) }}</button></td>
              <td>
                <div class="invoice-row-actions">
                  <button type="button" class="invoice-icon-button" :disabled="openingInvoiceId === invoice.id" title="مشاهده و ویرایش" :aria-label="`مشاهده و ویرایش فاکتور ${invoice.invoice_number}`" @click="openIssuedInvoice(invoice)"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>
                  <button type="button" class="invoice-icon-button invoice-icon-button--delete" title="حذف فاکتور" :aria-label="`حذف فاکتور ${invoice.invoice_number}`" @click="invoiceToDelete = invoice"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg></button>
                </div>
              </td>
            </tr></tbody>
          </table>
        </div>
      </section>

    </div>

    <AppModal title="تاریخچه لیست" size="lg"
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
    <DeliveryInvoiceEitaaModal :is-open="showInvoiceEitaaModal" :invoice="eitaaInvoice" :list-id="list?.id"
      @close="closeInvoiceEitaaModal" @eitaa-updated="handleEitaaUpdated" @edit-invoice="openInvoiceRevision" />
    <DeliveryInvoiceSendModal :is-open="showInvoiceSendModal" :invoice="sendInvoice"
      :saving="updatingSendStatus" @close="closeInvoiceSendModal"
      @save="handleInvoiceSend" @request-unsent="invoiceToResetSend = sendInvoice" />
    <DeliverySettlementModal :is-open="showSettlementModal" :summary="settlementSummary" :saving="settlementSaving"
      :selected-invoice="settlementInvoice" @close="showSettlementModal = false" @record="handleRecordPayment" @void="handleVoidPayment" />
    <ConfirmModal :is-open="Boolean(invoiceToResetSend)" title="لغو وضعیت ارسال فاکتور"
      :message="`فاکتور ${invoiceToResetSend?.invoice_number || ''} دوباره به وضعیت «ارسال‌نشده» برگردد؟ این عملیات در تاریخچه ثبت می‌شود.`"
      :loading="updatingSendStatus" confirm-text="بله، ارسال‌نشده شود" loading-text="در حال ثبت..."
      @confirm="confirmResetInvoiceSend" @cancel="invoiceToResetSend = null" />
    <ConfirmModal :is-open="Boolean(invoiceToDelete)" title="حذف فاکتور"
      :message="`فاکتور ${invoiceToDelete?.invoice_number || ''} حذف شود؟ اگر ارسال شده، پس از اصلاح باید نسخه جدید را دوباره در ایتا بفرستید. این کار در تاریخچه ثبت می‌شود.`"
      :loading="deletingInvoice" confirm-text="بله، حذف شود" loading-text="در حال حذف..."
      @confirm="confirmDeleteInvoice" @cancel="invoiceToDelete = null" />
  </div>
</template>

<script setup>
import AppRouteHeader from '../ui/AppRouteHeader.vue';
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useReturnNavigation } from '../../composables/useReturnNavigation';
import { useToast } from 'vue-toastification';
import AppContentState from '../AppContentState.vue';
import ConfirmModal from '../ConfirmModal.vue';
import AppModal from '../ui/AppModal.vue';
import DeliveryInvoiceIssueModal from './DeliveryInvoiceIssueModal.vue';
import DeliveryProformaPreviewModal from './DeliveryProformaPreviewModal.vue';
import DeliveryInvoicePreviewModal from './DeliveryInvoicePreviewModal.vue';
import DeliveryInvoiceEitaaModal from './DeliveryInvoiceEitaaModal.vue';
import DeliveryInvoiceSendModal from './DeliveryInvoiceSendModal.vue';
import DeliverySettlementModal from './DeliverySettlementModal.vue';
import DeliveryListDraftEditorRoute from './DeliveryListDraftEditorRoute.vue';
import DeliveryListSaveIndicators from './DeliveryListSaveIndicators.vue';
import { useDeliveryListStore } from '../../stores/deliveryListStore';
import { toPersianDate } from '../../utils/dateConverter';

const route = useRoute();
const router = useRouter();
const goBack = useReturnNavigation();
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
const settlementInvoice = ref(null);
const downloadingInvoiceId = ref(null);
const openingInvoiceId = ref(null);
const loadingInvoicePdf = ref(false);
const editingInvoice = ref(false);
const showIssuedInvoiceModal = ref(false);
const selectedInvoice = ref(null);
const invoicePdfBlob = ref(null);
const invoicePdfFilename = ref('');
const invoicePdfUrl = ref('');
const showInvoiceSendModal = ref(false);
const sendInvoice = ref(null);
const loadingSendInvoiceId = ref(null);
const showInvoiceEitaaModal = ref(false);
const eitaaInvoice = ref(null);
const loadingEitaaInvoiceId = ref(null);
const revisionFromEitaa = ref(false);
const updatingSendStatus = ref(false);
const invoiceToResetSend = ref(null);
const invoiceToDelete = ref(null);
const deletingInvoice = ref(false);
const showProformaModal = ref(false);
const loadingProforma = ref(false);
const downloadingProforma = ref(false);
const proformaPdfBlob = ref(null);
const proformaPdfUrl = ref('');

const returnRows = computed(() => (list.value?.return_events || []).flatMap((event) => (
  event.items.map((item) => ({ ...item, returned_at: event.returned_at, received_by_name: event.received_by_name }))
)));
const pendingInvoiceCount = computed(() => returnRows.value.filter((item) =>
  !item.rental_invoice_id && !item.invoice_excluded_at).length);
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
  toast.success(`فاکتور ${result.data.invoice.invoice_number} ساخته شد؛ پس از ارسال، صدور آن ثبت می‌شود`);
  await openInvoiceEitaa(result.data.invoice);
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

async function openSettlement(invoice = null) {
  if (loadingSettlement.value) return;
  settlementInvoice.value = invoice && typeof invoice === 'object' ? invoice : null;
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
  syncInvoiceSettlementStatuses(result.data);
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
  syncInvoiceSettlementStatuses(result.data);
  toast.success('پرداخت باطل شد و وضعیت تسویه دوباره محاسبه شد');
}

function syncInvoiceSettlementStatuses(summary) {
  const statuses = new Map((summary?.invoices || []).map((invoice) => [invoice.id, invoice.settlement_status]));
  for (const invoice of list.value?.invoices || []) {
    if (statuses.has(invoice.id)) invoice.settlement_status = statuses.get(invoice.id);
  }
}

function settlementStatusLabel(status) {
  return ({ UNPAID: 'تسویه‌نشده', PARTIAL: 'تسویه جزئی', PAID: 'تسویه کامل' })[status] || 'تسویه‌نشده';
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
  if (pdfResult.success) setInvoicePdfBlob(pdfResult.data, pdfResult.filename);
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
  await editorRef.value?.refreshAfterInvoiceChange(result.data.list);
  const previewResult = await listStore.getInvoicePreview(list.value.id);
  invoicePreview.value = previewResult.success ? previewResult.data : null;
  toast.success('تغییرات فاکتور ذخیره شد');
  const refreshed = await refreshInvoicePdf();
  if (downloadAfter && refreshed) await downloadPreparedInvoice();
  if (revisionFromEitaa.value) {
    const revisedInvoice = selectedInvoice.value;
    closeIssuedInvoiceModal();
    await openInvoiceEitaa(revisedInvoice);
  }
}

async function confirmDeleteInvoice() {
  if (!invoiceToDelete.value || deletingInvoice.value) return;
  deletingInvoice.value = true;
  const result = await listStore.deleteInvoice(list.value.id, invoiceToDelete.value.id);
  deletingInvoice.value = false;
  if (!result.success) return toast.error(result.message);
  list.value = result.data.list;
  invoiceToDelete.value = null;
  await editorRef.value?.refreshAfterInvoiceChange(result.data.list);
  toast.success('فاکتور حذف شد');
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

async function openInvoiceEitaa(invoice) {
  if (loadingEitaaInvoiceId.value) return;
  loadingEitaaInvoiceId.value = invoice.id;
  const result = await listStore.getInvoice(list.value.id, invoice.id);
  loadingEitaaInvoiceId.value = null;
  if (!result.success) return toast.error(result.message);
  eitaaInvoice.value = result.data;
  showInvoiceEitaaModal.value = true;
}

async function openInvoiceRevision() {
  if (!eitaaInvoice.value) return;
  const invoice = eitaaInvoice.value;
  closeInvoiceEitaaModal();
  revisionFromEitaa.value = true;
  await openIssuedInvoice(invoice);
  if (!showIssuedInvoiceModal.value) revisionFromEitaa.value = false;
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
  eitaaInvoice.value = result.invoice;
  toast.success(result.invoice.eitaa_issued_at ? 'صدور فاکتور در ایتا تأیید شد' : 'نتیجه ارسال به ایتا ثبت شد');
}

function closeInvoiceEitaaModal() {
  showInvoiceEitaaModal.value = false;
  eitaaInvoice.value = null;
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
  setInvoicePdfBlob(result.data, result.filename);
  return true;
}

async function downloadPreparedInvoice() {
  if (downloadingInvoiceId.value || !selectedInvoice.value) return;
  if (!invoicePdfBlob.value && !(await refreshInvoicePdf())) return;
  downloadingInvoiceId.value = selectedInvoice.value.id;
  const url = URL.createObjectURL(invoicePdfBlob.value);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = invoicePdfFilename.value;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  downloadingInvoiceId.value = null;
  toast.success('فایل PDF فاکتور دانلود شد');
}

function setInvoicePdfBlob(blob, filename) {
  releaseInvoicePdfUrl();
  invoicePdfBlob.value = blob;
  invoicePdfFilename.value = filename;
  invoicePdfUrl.value = URL.createObjectURL(blob);
}

function releaseInvoicePdfUrl() {
  if (invoicePdfUrl.value) URL.revokeObjectURL(invoicePdfUrl.value);
  invoicePdfUrl.value = '';
  invoicePdfBlob.value = null;
  invoicePdfFilename.value = '';
}

function closeIssuedInvoiceModal() {
  showIssuedInvoiceModal.value = false;
  selectedInvoice.value = null;
  revisionFromEitaa.value = false;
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
    ISSUE_INVOICE: 'ثبت فاکتور',
    CONFIRM_EITAA_ISSUE: 'تأیید صدور در ایتا',
    DELETE_INVOICE: 'حذف فاکتور',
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
    `فاکتور ${invoiceName} ثبت شد؛ مبلغ ${formatCurrency(after.final_amount_toman)}${after.issued_at ? `؛ تاریخ ثبت: ${formatAuditDateTime(after.issued_at)}` : ''}.`
  ];
  if (entry.action === 'CONFIRM_EITAA_ISSUE') return [`صدور فاکتور ${invoiceName} در ایتا به روش ${after.method === 'MANUAL' ? 'دستی' : 'API'} تأیید شد.`];
  if (entry.action === 'DELETE_INVOICE') return [`فاکتور ${invoiceName} حذف شد.`];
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
      ? ['وضعیت «از فردا» تغییر کرده است؛ مقدار قبلی ثبت نشده است.']
      : [`از فردا: ${before.night_before ? 'فعال' : 'غیرفعال'} ← ${after.night_before ? 'فعال' : 'غیرفعال'}`];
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
.detail-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.45rem;
  padding: .5rem .95rem;
  border: 1px solid transparent;
  border-radius: .65rem;
  font-size: .79rem;
  font-weight: 800;
  white-space: nowrap;
  transition: background .15s, border-color .15s, transform .15s;
}
.detail-action:not(:disabled):hover { transform: translateY(-1px); }
.detail-action:disabled { opacity: .55; cursor: wait; }
.detail-action--primary { color: #fff; background: #0b6252; }
.detail-action--primary:not(:disabled):hover { background: #075142; }
.detail-action--payment { color: #fff; background: #24679a; }
.detail-action--payment:not(:disabled):hover { background: #195782; }
.detail-action--quiet { color: #315564; border-color: #d7e3e3; background: #f7faf9; }
.detail-action--quiet:not(:disabled):hover { border-color: #a9cbbe; background: #eff8f3; }
.detail-action--back { color: #64748b; border-color: #e2e8f0; background: white; }
.detail-action--back:not(:disabled):hover { background: #f8fafc; }

.invoice-panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1.15rem 1.35rem;
  border-bottom: 1px solid #e6ece9;
  background: linear-gradient(90deg, #fff 0%, #f6faf8 100%);
}
.invoice-panel-heading h3 { color: #164e42; font-size: 1rem; font-weight: 900; }
.invoice-panel-heading p { margin-top: .2rem; color: #64748b; font-size: .73rem; }
.invoice-count { flex: none; padding: .35rem .7rem; border-radius: 999px; background: #e6f4ed; color: #08745d; font-size: .72rem; font-weight: 800; }
.invoice-table-wrap { padding: 1rem 1.25rem 1.25rem; overflow-x: auto; }
.invoice-table { width: 100%; min-width: 1100px; border: 1px solid #e5ece8; border-collapse: separate; border-spacing: 0; border-radius: .75rem; overflow: hidden; }
.invoice-table th { padding: .85rem .95rem; background: #f3f7f5; color: #466258; font-size: .72rem; font-weight: 800; text-align: right; white-space: nowrap; }
.invoice-table td { padding: .95rem; border-top: 1px solid #eaf0ec; color: #334155; font-size: .82rem; vertical-align: middle; }
.invoice-table tbody tr { background: white; transition: background .15s; }
.invoice-table tbody tr:hover { background: #f9fcfa; }
.invoice-table th:last-child, .invoice-table td:last-child { width: 7rem; }
.invoice-number { color: #0c7763; font-size: .94rem; font-weight: 900; direction: ltr; display: inline-block; }
.invoice-reservation-number { color: #475569; font-size: .83rem; font-weight: 800; direction: ltr; display: inline-block; }
.invoice-type { display: inline-block; padding: .3rem .6rem; border: 1px solid #e3e9ee; border-radius: .4rem; background: #f8fafc; font-weight: 700; }
.invoice-date { white-space: nowrap; color: #64748b !important; }
.invoice-amount { white-space: nowrap; color: #172f43; font-size: .88rem; font-weight: 900; }
.invoice-issue-status, .invoice-send-status { display: inline-flex; align-items: center; justify-content: center; gap: .4rem; min-height: 2rem; padding: .3rem .65rem; border-radius: 999px; font-size: .73rem; font-weight: 800; white-space: nowrap; }
.invoice-issue-status--done { color: #047857; background: #e8f7ef; }
.invoice-issue-status--pending { color: #a16207; background: #fff6e3; }
.invoice-issue-status { cursor: pointer; border: 0; }
.invoice-issue-status:hover:not(:disabled) { filter: brightness(.96); }
.invoice-issue-status:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.invoice-issue-status:disabled { opacity: .6; cursor: wait; }
.invoice-status-dot { width: .4rem; height: .4rem; border-radius: 50%; background: currentColor; }
.invoice-send-status { border-width: 1px; cursor: pointer; }
.invoice-send-status:hover { filter: brightness(.97); }
.invoice-settlement-status { min-height: 2rem; padding: .3rem .7rem; border-radius: 999px; font-size: .73rem; font-weight: 800; white-space: nowrap; border: 1px solid transparent; cursor: pointer; }
.invoice-settlement-status--unpaid { color: #9a3412; background: #fff7ed; border-color: #fed7aa; }
.invoice-settlement-status--partial { color: #92400e; background: #fffbeb; border-color: #fde68a; }
.invoice-settlement-status--paid { color: #047857; background: #ecfdf5; border-color: #a7f3d0; }
.invoice-settlement-status:hover:not(:disabled) { filter: brightness(.96); }
.invoice-settlement-status:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.invoice-row-actions { display: flex; align-items: center; gap: .4rem; }
.invoice-icon-button { display: inline-flex; align-items: center; justify-content: center; width: 2.2rem; height: 2.2rem; border: 1px solid #dce7e1; border-radius: .55rem; background: #f6faf8; color: #276b57; transition: background .15s, border-color .15s; }
.invoice-icon-button:hover:not(:disabled) { background: #e8f5ed; border-color: #a8cdbb; }
.invoice-icon-button--delete { color: #be4b55; border-color: #f6d8dc; background: #fff7f8; }
.invoice-icon-button--delete:hover:not(:disabled) { background: #ffecef; border-color: #ecaab2; }
.invoice-icon-button:disabled { opacity: .5; cursor: wait; }
.invoice-icon-button svg { width: 1.1rem; height: 1.1rem; }

@media (max-width: 767px) {
  .invoice-panel-heading { align-items: flex-start; }
  .invoice-panel-heading p { max-width: 15rem; }
  .invoice-table-wrap { padding: .7rem; }
}
</style>
