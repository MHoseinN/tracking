<template>
  <div ref="tableSectionRef" class="space-y-5">
    <AppRouteHeader>
      <AppButton variant="primary" :loading="creatingList" @click="createNewList">لیست جدید</AppButton>
      <AppButton variant="secondary" @click="openCustomerForm">مشتری جدید</AppButton>
    </AppRouteHeader>

    <section class="app-panel p-4">
      <div class="flex flex-wrap items-center gap-3">
        <strong class="text-sm text-slate-800">ارسال گروهی به ایتا</strong>
        <span class="text-xs text-slate-500">{{ selectedBulkListIds.length }} لیست انتخاب شده</span>
        <select v-model="bulkFormat" class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          @change="bulkItems = []; bulkResults = []">
          <option value="TEXT">فاکتور متنی</option><option value="IMAGE">فاکتور تصویری</option>
        </select>
        <button type="button" class="app-button-secondary" :disabled="bulkBusy || !selectedBulkListIds.length" @click="prepareBulk">
          بررسی فاکتورهای انتخاب‌شده
        </button>
      </div>
      <div v-if="bulkItems.length" class="mt-4 space-y-3">
        <p class="text-xs text-slate-600">{{ bulkItems.length }} فاکتور آمادهٔ ارسال است. پس از ارسال، هر مورد را در گروه بررسی و تأیید کنید.</p>
        <div class="max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white">
          <div v-for="item in bulkItems" :key="item.invoice_id" class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-sm">
            <span>{{ item.customer_name }} — {{ item.invoice_number }}</span>
            <select v-if="bulkFormat === 'TEXT'" v-model="item.salutation" class="rounded border border-slate-300 px-2 py-1" :disabled="bulkResults.length > 0" @change="refreshBulkText(item)">
              <option value="MR">آقا</option><option value="MS">خانم</option>
            </select>
            <label v-if="bulkFormat === 'TEXT'" class="w-full text-xs font-bold text-slate-700">
              متن پیام (قابل ویرایش)
              <textarea v-model="item.text" dir="rtl" rows="5" maxlength="3900" :disabled="bulkResults.length > 0"
                class="mt-1 w-full resize-y rounded border border-slate-300 p-2 text-sm font-normal leading-6"></textarea>
            </label>
            <span v-if="bulkResult(item)?.error" class="text-rose-700">{{ bulkResult(item).error }}</span>
            <span v-else-if="bulkResult(item)?.dispatch?.status === 'FAILED'" class="text-rose-700">ارسال ناموفق</span>
            <div v-else-if="['SENDING','AWAITING_CONFIRMATION','UNCERTAIN'].includes(bulkResult(item)?.dispatch?.status)" class="flex gap-2">
              <span class="text-amber-700">در انتظار بررسی گروه</span>
              <button type="button" class="text-emerald-700 underline" :disabled="bulkBusy" @click="confirmBulkItem(item, true)">ارسال شد</button>
              <button type="button" class="text-rose-700 underline" :disabled="bulkBusy" @click="confirmBulkItem(item, false)">ارسال نشد</button>
            </div>
            <span v-else-if="bulkResult(item)?.dispatch?.status === 'CONFIRMED'" class="text-emerald-700">تأیید شد</span>
            <span v-else-if="bulkResult(item)?.dispatch?.status === 'NOT_DELIVERED'" class="text-slate-500">ارسال نشد</span>
          </div>
        </div>
        <button type="button" class="app-button-primary" :disabled="bulkBusy || bulkResults.length > 0 || (bulkFormat === 'TEXT' && bulkItems.some((item) => !item.text?.trim()))" @click="sendBulk">
          {{ bulkBusy ? 'در حال ارسال...' : `ارسال ${bulkItems.length} فاکتور به گروه ایتا` }}
        </button>
      </div>
    </section>

    <AppTablePanel>
      <template #filters>
        <AppFilterBar :expanded="filtersExpanded" collapsible columns-class="md:grid-cols-2 lg:grid-cols-4"
          advanced-columns-class="md:grid-cols-2 lg:grid-cols-4" @update:expanded="filtersExpanded = $event">
          <label class="app-filter-field">
            <span class="app-filter-label">جستجو</span>
            <input v-model.trim="searchQuery" type="search" placeholder="مشتری یا شماره لیست"
              class="app-filter-control" />
          </label>
          <label class="app-filter-field">
            <span class="app-filter-label">تاریخ تحویل</span>
            <JalaliDatePicker v-model="deliveryDateFilter" input-class="app-filter-control !h-11" />
          </label>
          <label class="app-filter-field">
            <span class="app-filter-label">وضعیت لیست</span>
            <CustomSelect v-model="listStatusFilter" :options="listStatusOptions" trigger-class="app-filter-control" />
          </label>
          <label class="app-filter-field"><span class="app-filter-label">وضعیت ارسال</span>
            <CustomSelect v-model="sendStatusFilter" :options="sendStatusOptions" trigger-class="app-filter-control" />
          </label>
          <template #advanced>
            <label class="app-filter-field"><span class="app-filter-label">وضعیت فاکتور</span>
              <CustomSelect v-model="invoiceStatusFilter" :options="invoiceStatusOptions"
                trigger-class="app-filter-control" />
            </label>
            <label class="app-filter-field"><span class="app-filter-label">وضعیت تسویه</span>
              <CustomSelect v-model="settlementStatusFilter" :options="settlementStatusOptions"
                trigger-class="app-filter-control" />
            </label>
          <label class="app-filter-field"><span class="app-filter-label">جست‌وجوی مبلغ لیست / فاکتور</span>
              <input v-model.trim="invoiceAmountFilter" type="search" inputmode="numeric" placeholder="مثلاً ۷۳۰٬۰۰۰"
                class="app-filter-control" /></label>
          </template>
          <template #actions>
            <AppButton variant="secondary" @click="clearFilters">پاک‌کردن فیلترها</AppButton>
          </template>
        </AppFilterBar>
      </template>

      <AppDataTable class="delivery-lists-table" :column-count="9" :loading="draftStore.loading"
        :empty="!filteredDrafts.length" min-width="100%" sticky-header loading-message="در حال دریافت لیست‌ها..."
        empty-message="لیستی با این جست‌وجو یا فیلتر پیدا نشد.">
        <template #head>
          <tr>
            <th>ردیف</th>
            <th>مشتری</th>
            <th>تاریخ تحویل</th>
            <th>وضعیت لیست</th>
            <th>فاکتور</th>
            <th>ارسال</th>
            <th>تسویه</th>
            <th>مبلغ لیست / فاکتور</th>
            <th>عملیات</th>
          </tr>
        </template>

        <tr v-for="(draft, index) in paginatedDrafts" :key="draft.id" class="app-table-row delivery-list-row"
          tabindex="0" :aria-label="`باز کردن لیست ${draft.list_number || draft.id} مربوط به ${draft.customer_name || 'مشتری نامشخص'}`"
          @click="openListRow($event, draft)" @keydown.enter.self="router.push(`/lists/${draft.id}`)">
          <td class="text-center font-bold text-slate-500">
            <input v-if="hasIssuedInvoice(draft) && draft.invoice_send_status !== 'SENT'" type="checkbox"
              :checked="selectedBulkListIds.includes(draft.id)" :aria-label="`انتخاب لیست ${draft.list_number || draft.id} برای ارسال گروهی`"
              @click.stop @change="toggleBulkList(draft.id)" />
            {{ formatNumber(rowStartIndex + index + 1) }}
          </td>
          <td class="font-bold text-slate-900">{{ draft.customer_name || 'نامشخص' }}</td>
          <td class="text-center">{{ formatDate(draft.delivered_at) }}</td>
          <td class="text-center">
            <AppStatusButton group="list" :status="draft.status" :loading="isActionLoading(draft, 'list')"
              :aria-label="`مدیریت وضعیت لیست ${draft.list_number || draft.id}`" @click="manageListStatus(draft)" />
          </td>
          <td class="text-center">
            <AppStatusButton group="invoice" :status="invoiceWorkflowStatus(draft)" :loading="isActionLoading(draft, 'invoice')"
              :aria-label="`مدیریت فاکتور لیست ${draft.list_number || draft.id}`" @click="manageInvoice(draft)" />
          </td>
          <td class="text-center">
            <AppStatusButton v-if="hasIssuedInvoice(draft)" group="send"
              :status="draft.invoice_send_status" :loading="isActionLoading(draft, 'send')"
              :aria-label="`مدیریت ارسال فاکتور لیست ${draft.list_number || draft.id}`"
              @click="manageInvoiceSend(draft)" />
            <AppStatusBadge v-else group="send" :status="draft.invoice_send_status" />
          </td>
          <td class="text-center">
            <AppStatusButton v-if="draft.status !== 'DRAFT'" group="settlement" :status="draft.settlement_status"
              :loading="isActionLoading(draft, 'settlement')"
              :aria-label="`مدیریت تسویه لیست ${draft.list_number || draft.id}`" @click="openSettlement(draft)" />
            <AppStatusBadge v-else group="settlement" :status="draft.settlement_status" />
          </td>
          <td class="text-center font-black text-slate-800">
            {{ draft.status !== 'DRAFT' ? formatCurrency(draft.payable_total_toman) : '—' }}
          </td>
          <td>
            <div class="delivery-list-actions">
              <AppIconButton label="مشاهده جزئیات" size="sm" @click="router.push(`/lists/${draft.id}`)">
                <svg class="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="5" cy="12" r="1.7" />
                  <circle cx="12" cy="12" r="1.7" />
                  <circle cx="19" cy="12" r="1.7" />
                </svg>
              </AppIconButton>
              <AppIconButton v-if="draft.status !== 'DRAFT'" label="ویرایش لیست" size="sm" variant="primary"
                :loading="isActionLoading(draft, 'edit')" @click="openEditModal(draft)">
                <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M11 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5m-1.5-9.5a2.1 2.1 0 0 1 3 3L12 15H9v-3z" />
                </svg>
              </AppIconButton>
              <AppIconButton label="حذف رکورد" size="sm" variant="danger" @click="draftToDelete = draft">
                <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M6 7h12m-9 0V5h6v2m-8 0 1 13h8l1-13M10 11v5m4-5v5" />
                </svg>
              </AppIconButton>
            </div>
          </td>
        </tr>
      </AppDataTable>

      <template #footer>
        <AppPagination :total-rows="totalRows" :row-start-index="rowStartIndex" :page-size="pageSize"
          :page-size-options="pageSizeOptions" :current-page="currentPage" :total-pages="totalPages"
          :visible-page-numbers="visiblePageNumbers" @update:page-size="pageSize = $event" @go-to-page="goToPage" />
      </template>
    </AppTablePanel>

    <CustomerFormModal :is-open="showCustomerForm" :existing-customers="invoiceStore.customers"
      @close="showCustomerForm = false" @saved="handleCustomerSaved" />

    <ConfirmModal :is-open="Boolean(draftToDelete)" title="حذف رکورد لیست"
      :message="`آیا از حذف ${draftToDelete?.list_number ? `لیست شماره ${draftToDelete.list_number}` : 'این پیش‌نویس'}${draftToDelete?.customer_name ? ` مربوط به مشتری «${draftToDelete.customer_name}»` : ''} مطمئن هستید؟`"
      :loading="deleting" confirm-text="بله، حذف شود" loading-text="در حال حذف..." @confirm="confirmDelete"
      @cancel="draftToDelete = null" />

    <DeliveryInvoiceIssueModal :is-open="showInvoiceIssueModal" :preview="invoicePreview" :saving="issuingInvoice"
      @close="closeInvoiceIssueModal" @issue="handleIssueInvoice" @exclude="handleExcludeInvoiceItems" />
    <DeliveryInvoiceSendModal :is-open="showInvoiceSendModal" :invoice="sendInvoice" :list-id="sendTargetList?.id" :saving="updatingSendStatus"
      @close="closeInvoiceSendModal" @save="handleInvoiceSend" @eitaa-updated="handleEitaaUpdated" @request-unsent="invoiceToResetSend = sendInvoice" />
    <DeliverySettlementModal :is-open="showSettlementModal" :summary="settlementSummary" :saving="settlementSaving"
      @close="showSettlementModal = false" @record="handleRecordPayment" @void="handleVoidPayment" />
    <DeliveryListEditModal :is-open="Boolean(editingList)" :list="editingList" :customers="invoiceStore.customers"
      :saving="editSaving" @close="closeEditModal" @save="handleEditSave" />
    <ConfirmModal :is-open="Boolean(invoiceToResetSend)" title="لغو وضعیت ارسال فاکتور"
      :message="`فاکتور ${invoiceToResetSend?.invoice_number || ''} دوباره به وضعیت «ارسال‌نشده» برگردد؟ این تغییر در تاریخچه ثبت می‌شود.`"
      :loading="updatingSendStatus" confirm-text="بله، ارسال‌نشده شود" loading-text="در حال ثبت..."
      @confirm="confirmResetInvoiceSend" @cancel="invoiceToResetSend = null" />
  </div>
</template>

<script setup>
import AppRouteHeader from '../ui/AppRouteHeader.vue';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useToast } from 'vue-toastification';
import ConfirmModal from '../ConfirmModal.vue';
import CustomerFormModal from '../CustomerFormModal.vue';
import CustomSelect from '../CustomSelect.vue';
import JalaliDatePicker from '../JalaliDatePicker.vue';
import AppPagination from '../AppPagination.vue';
import AppButton from '../ui/AppButton.vue';
import AppDataTable from '../ui/AppDataTable.vue';
import AppFilterBar from '../ui/AppFilterBar.vue';
import AppIconButton from '../ui/AppIconButton.vue';
import AppStatusBadge from '../ui/AppStatusBadge.vue';
import AppStatusButton from '../ui/AppStatusButton.vue';
import AppTablePanel from '../ui/AppTablePanel.vue';
import DeliveryInvoiceIssueModal from './DeliveryInvoiceIssueModal.vue';
import DeliveryInvoiceSendModal from './DeliveryInvoiceSendModal.vue';
import DeliveryListEditModal from './DeliveryListEditModal.vue';
import DeliverySettlementModal from './DeliverySettlementModal.vue';
import { deliveryListService } from '../../modules/delivery-lists/api/deliveryList.service';
import { usePaginatedList } from '../../composables/usePaginatedList';
import { useDeliveryListStore } from '../../stores/deliveryListStore';
import { invoiceWorkflowStatus } from '../../utils/invoiceWorkflowStatus';
import { useInvoiceStore } from '../../stores/invoiceStore';
import { toPersianDate } from '../../utils/dateConverter';
import { normalizeNumericSearch } from '../../utils/numberSearch';
import { STATUS_GROUPS } from '../../utils/statusStyles';
import { getApiErrorMessage } from '../../utils/apiError';

const router = useRouter();
const toast = useToast();
const draftStore = useDeliveryListStore();
const invoiceStore = useInvoiceStore();
const tableSectionRef = ref(null);
const creatingList = ref(false);
const showCustomerForm = ref(false);
const selectedBulkListIds = ref([]);
const bulkFormat = ref('TEXT');
const bulkItems = ref([]);
const bulkResults = ref([]);
const bulkBusy = ref(false);

function toggleBulkList(id) {
  selectedBulkListIds.value = selectedBulkListIds.value.includes(id)
    ? selectedBulkListIds.value.filter((value) => value !== id)
    : [...selectedBulkListIds.value, id];
  bulkItems.value = [];
  bulkResults.value = [];
}

function bulkResult(item) {
  return bulkResults.value.find((result) => Number(result.invoice_id) === Number(item.invoice_id));
}

async function prepareBulk() {
  if (bulkBusy.value) return;
  bulkBusy.value = true;
  bulkItems.value = [];
  bulkResults.value = [];
  try {
    for (const id of selectedBulkListIds.value) {
      const result = await draftStore.getListDetails(id);
      if (!result.success) throw new Error(result.message);
      for (const invoice of result.data.invoices || []) {
        if (invoice.send_status === 'SENT') continue;
        const text = bulkFormat.value === 'TEXT'
          ? (await deliveryListService.previewEitaaInvoice(id, invoice.id, 'TEXT', 'MR')).data.text : '';
        bulkItems.value.push({ list_id: id, invoice_id: invoice.id,
          invoice_number: invoice.invoice_number, customer_name: result.data.customer_name || 'مشتری', salutation: 'MR', text });
      }
    }
    if (bulkItems.value.length > 30) {
      bulkItems.value = [];
      toast.error('در هر نوبت حداکثر ۳۰ فاکتور را انتخاب کنید');
    } else if (!bulkItems.value.length) toast.info('فاکتور ارسال‌نشده‌ای در لیست‌های انتخاب‌شده وجود ندارد');
  } catch (error) { toast.error(error.message || 'دریافت فاکتورها انجام نشد'); }
  finally { bulkBusy.value = false; }
}

async function refreshBulkText(item) {
  try {
    item.text = (await deliveryListService.previewEitaaInvoice(item.list_id, item.invoice_id, 'TEXT', item.salutation)).data.text;
  } catch (error) { toast.error(getApiErrorMessage(error, 'متن فاکتور آماده نشد')); }
}

async function sendBulk() {
  if (bulkBusy.value || !bulkItems.value.length || bulkResults.value.length) return;
  bulkBusy.value = true;
  try {
    bulkResults.value = (await deliveryListService.sendEitaaInvoicesBulk(bulkItems.value, bulkFormat.value)).data.results;
    toast.info('نتیجه ارسال هر فاکتور را در گروه بررسی و تأیید کنید');
  } catch (error) { toast.error(getApiErrorMessage(error, 'ارسال گروهی انجام نشد')); }
  finally { bulkBusy.value = false; }
}

async function confirmBulkItem(item, delivered) {
  if (bulkBusy.value) return;
  bulkBusy.value = true;
  try {
    const result = (await deliveryListService.confirmEitaaInvoice(item.list_id, item.invoice_id, delivered)).data;
    const index = bulkResults.value.findIndex((row) => Number(row.invoice_id) === Number(item.invoice_id));
    bulkResults.value[index] = { ...bulkResults.value[index], dispatch: result.dispatch };
    await draftStore.fetchLists({ silent: true });
  } catch (error) { toast.error(getApiErrorMessage(error, 'تأیید ارسال انجام نشد')); }
  finally { bulkBusy.value = false; }
}

async function openCustomerForm() {
  try {
    await invoiceStore.fetchCustomers();
    showCustomerForm.value = true;
  } catch {
    toast.error(invoiceStore.error || 'دریافت فهرست مشتریان انجام نشد');
  }
}

async function handleCustomerSaved() {
  showCustomerForm.value = false;
  await Promise.allSettled([invoiceStore.fetchCustomers(), invoiceStore.fetchCustomersOverview()]);
}

async function createNewList() {
  if (creatingList.value) return;
  creatingList.value = true;
  try {
    const result = await draftStore.createDraft();
    if (!result.success) return toast.error(result.message);
    await router.push(`/lists/${result.data.id}/edit`);
  } finally {
    creatingList.value = false;
  }
}

const searchQuery = ref('');
const filtersExpanded = ref(false);
const deliveryDateFilter = ref('');
const listStatusFilter = ref('all');
const invoiceStatusFilter = ref('all');
const sendStatusFilter = ref('all');
const settlementStatusFilter = ref('all');
const invoiceAmountFilter = ref('');
const invoiceAmountQuery = computed(() => normalizeNumericSearch(invoiceAmountFilter.value));
const deleting = ref(false);
const draftToDelete = ref(null);
const actionLoadingKey = ref('');
const invoiceTargetList = ref(null);
const invoicePreview = ref(null);
const showInvoiceIssueModal = ref(false);
const issuingInvoice = ref(false);
const sendTargetList = ref(null);
const sendInvoice = ref(null);
const showInvoiceSendModal = ref(false);
const updatingSendStatus = ref(false);
const invoiceToResetSend = ref(null);
const showSettlementModal = ref(false);
const settlementSummary = ref(null);
const settlementSaving = ref(false);
const editingList = ref(null);
const editSaving = ref(false);
let stopRealtime = null;
let syncInFlight = false;
const notifiedPendingInvoiceIds = new Set();

function statusOptions(group, allLabel) {
  return [
    { label: allLabel, value: 'all' },
    ...Object.entries(STATUS_GROUPS[group]).map(([value, meta]) => ({ value, label: meta.label }))
  ];
}

const listStatusOptions = statusOptions('list', 'همه لیست‌ها');
const invoiceStatusOptions = statusOptions('invoice', 'همه فاکتورها');
const sendStatusOptions = statusOptions('send', 'همه ارسال‌ها');
const settlementStatusOptions = statusOptions('settlement', 'همه تسویه‌ها');

const filteredDrafts = computed(() => {
  const query = searchQuery.value.toLowerCase();
  return draftStore.lists.filter((draft) => {
    const matchesListStatus = listStatusFilter.value === 'all' || draft.status === listStatusFilter.value;
    const matchesInvoiceStatus = invoiceStatusFilter.value === 'all'
      || invoiceWorkflowStatus(draft) === invoiceStatusFilter.value;
    const matchesSendStatus = sendStatusFilter.value === 'all' || draft.invoice_send_status === sendStatusFilter.value;
    const matchesSettlementStatus = settlementStatusFilter.value === 'all' || draft.settlement_status === settlementStatusFilter.value;
    const matchesInvoiceAmount = !invoiceAmountQuery.value || (
      draft.status !== 'DRAFT'
      && normalizeNumericSearch(draft.payable_total_toman).includes(invoiceAmountQuery.value)
    );
    const matchesDeliveryDate = !deliveryDateFilter.value || formatDate(draft.delivered_at) === deliveryDateFilter.value;
    const matchesQuery = !query
      || String(draft.customer_name || '').toLowerCase().includes(query)
      || String(draft.created_by_name || '').toLowerCase().includes(query)
      || String(draft.delivered_by_name || '').toLowerCase().includes(query)
      || String(draft.list_number || '').toLowerCase().includes(query);
    return matchesListStatus && matchesInvoiceStatus && matchesSendStatus && matchesSettlementStatus
      && matchesInvoiceAmount && matchesDeliveryDate && matchesQuery;
  });
});

const {
  currentPage,
  pageSize,
  pageSizeOptions,
  totalRows,
  totalPages,
  rowStartIndex,
  paginatedItems: paginatedDrafts,
  visiblePageNumbers,
  resetPage,
  goToPage
} = usePaginatedList(filteredDrafts, {
  initialPageSize: 15,
  pageSizeOptions: [10, 15, 20, 50, 100],
  resetSources: [searchQuery, deliveryDateFilter, listStatusFilter, invoiceStatusFilter, sendStatusFilter,
    settlementStatusFilter, invoiceAmountFilter],
  scrollTarget: tableSectionRef
});

onMounted(async () => {
  if (await loadLists()) notifyPendingInvoices();
  stopRealtime = deliveryListService.subscribeToChanges(syncLists);
});

onBeforeUnmount(() => {
  stopRealtime?.();
  stopRealtime = null;
});

async function loadLists({ silent = false, notify = true } = {}) {
  try {
    await draftStore.fetchLists({ silent });
    return true;
  } catch (_error) {
    if (notify) toast.error(draftStore.error);
    return false;
  }
}

function notifyPendingInvoices() {
  const pendingIds = draftStore.lists
    .filter((draft) => invoiceWorkflowStatus(draft) === 'WAITING')
    .map((draft) => draft.id);
  const hasNewPending = pendingIds.some((id) => !notifiedPendingInvoiceIds.has(id));
  notifiedPendingInvoiceIds.clear();
  pendingIds.forEach((id) => notifiedPendingInvoiceIds.add(id));
  if (hasNewPending) {
    toast.warning('لیست‌های دارای برگشتی در انتظار صدور فاکتور هستند. برای مشاهده، فیلتر «وضعیت فاکتور» را روی «در انتظار» بگذارید.', { timeout: 6000 });
  }
}

async function syncLists() {
  if (syncInFlight) return;
  syncInFlight = true;
  try {
    if (await loadLists({ silent: true, notify: false })) notifyPendingInvoices();
  }
  finally { syncInFlight = false; }
}

function clearFilters() {
  searchQuery.value = '';
  deliveryDateFilter.value = '';
  listStatusFilter.value = 'all';
  invoiceStatusFilter.value = 'all';
  sendStatusFilter.value = 'all';
  settlementStatusFilter.value = 'all';
  invoiceAmountFilter.value = '';
  resetPage();
}

function setActionLoading(list, action) {
  actionLoadingKey.value = list ? `${list.id}:${action}` : '';
}

function isActionLoading(list, action) {
  return actionLoadingKey.value === `${list.id}:${action}`;
}

async function confirmDelete() {
  if (!draftToDelete.value || deleting.value) return;
  deleting.value = true;
  const result = await draftStore.deleteList(draftToDelete.value.id);
  deleting.value = false;
  if (!result.success) return toast.error(result.message);
  toast.success('رکورد لیست حذف شد');
  draftToDelete.value = null;
}

async function openEditModal(list) {
  if (actionLoadingKey.value || editSaving.value) return;
  setActionLoading(list, 'edit');
  const [detailResult, customersResult] = await Promise.all([
    draftStore.getListDetails(list.id),
    invoiceStore.customers.length
      ? Promise.resolve(true)
      : invoiceStore.fetchCustomers().then(() => true).catch(() => false)
  ]);
  setActionLoading();
  if (!detailResult.success) return toast.error(detailResult.message);
  if (!customersResult) return toast.error(invoiceStore.error || 'دریافت فهرست مشتریان انجام نشد');
  editingList.value = {
    ...detailResult.data,
    invoice_total_toman: Number(list.invoice_total_toman) || 0,
    daily_total_toman: Number(list.daily_total_toman) || 0
  };
}

function closeEditModal() {
  if (editSaving.value) return;
  editingList.value = null;
}

async function handleEditSave(payload) {
  if (!editingList.value || editSaving.value) return;
  editSaving.value = true;
  const result = await draftStore.saveDraft(editingList.value.id, payload);
  editSaving.value = false;
  if (!result.success) return toast.error(result.message);
  editingList.value = null;
  await loadLists({ silent: true, notify: false });
  toast.success('تغییرات لیست ذخیره شد');
}

function openListRow(event, list) {
  if (event.target instanceof Element
    && event.target.closest('button, a, input, select, textarea, [role="button"]')) return;
  router.push(`/lists/${list.id}`);
}

async function manageListStatus(list) {
  if (list.status === 'DRAFT') return router.push(`/lists/${list.id}/edit`);
  return router.push(`/lists/${list.id}`);
}

async function manageInvoice(list) {
  if (list.status === 'DRAFT') {
    toast.info('ابتدا تحویل این پیش‌نویس را ثبت کنید');
    return router.push(`/lists/${list.id}/edit`);
  }
  setActionLoading(list, 'invoice');
  const result = await draftStore.getInvoicePreview(list.id);
  setActionLoading();
  if (!result.success) return toast.error(result.message);
  if (!(result.data.lines || []).length) {
    toast.info('مرجوعی فاکتورنشده‌ای برای صدور وجود ندارد؛ جزئیات لیست باز شد');
    return router.push(`/lists/${list.id}`);
  }
  invoiceTargetList.value = list;
  invoicePreview.value = result.data;
  showInvoiceIssueModal.value = true;
}

function closeInvoiceIssueModal() {
  if (issuingInvoice.value) return;
  showInvoiceIssueModal.value = false;
  invoiceTargetList.value = null;
  invoicePreview.value = null;
}

async function handleIssueInvoice(payload) {
  if (!invoiceTargetList.value || issuingInvoice.value) return;
  issuingInvoice.value = true;
  const result = await draftStore.issueInvoice(invoiceTargetList.value.id, payload);
  issuingInvoice.value = false;
  if (!result.success) return toast.error(result.message);
  const issuedList = invoiceTargetList.value;
  closeInvoiceIssueModal();
  toast.success(`فاکتور ${result.data.invoice.invoice_number} صادر شد`);
  sendTargetList.value = issuedList;
  sendInvoice.value = result.data.invoice;
  showInvoiceSendModal.value = true;
}

async function handleExcludeInvoiceItems(ids) {
  if (!invoiceTargetList.value || issuingInvoice.value) return;
  issuingInvoice.value = true;
  const result = await draftStore.excludeInvoiceItems(invoiceTargetList.value.id, ids);
  issuingInvoice.value = false;
  if (!result.success) return toast.error(result.message);
  closeInvoiceIssueModal();
  toast.success('اقلام بدون هزینه ثبت شدند و در سابقه برگشت باقی ماندند');
}

async function manageInvoiceSend(list) {
  setActionLoading(list, 'send');
  const detailResult = await draftStore.getListDetails(list.id);
  if (!detailResult.success) {
    setActionLoading();
    return toast.error(detailResult.message);
  }
  const invoices = detailResult.data.invoices || [];
  const targetInvoice = invoices.find((invoice) => invoice.send_status !== 'SENT') || invoices[invoices.length - 1];
  if (!targetInvoice) {
    setActionLoading();
    return toast.info('ابتدا فاکتور این لیست را صادر کنید');
  }
  const invoiceResult = await draftStore.getInvoice(list.id, targetInvoice.id);
  setActionLoading();
  if (!invoiceResult.success) return toast.error(invoiceResult.message);
  sendTargetList.value = list;
  sendInvoice.value = invoiceResult.data;
  showInvoiceSendModal.value = true;
}

async function handleInvoiceSend(payload) {
  if (updatingSendStatus.value || !sendInvoice.value || !sendTargetList.value) return;
  updatingSendStatus.value = true;
  const result = await draftStore.updateInvoiceSendStatus(sendTargetList.value.id, sendInvoice.value.id, payload);
  updatingSendStatus.value = false;
  if (!result.success) return toast.error(result.message);
  sendInvoice.value = result.data.invoice;
  toast.success('ارسال فاکتور ثبت شد');
}

async function handleEitaaUpdated(result) {
  sendInvoice.value = result.invoice;
  await draftStore.fetchLists({ silent: true });
  toast.success(result.invoice.send_status === 'SENT' ? 'ارسال فاکتور تأیید شد' : 'نتیجه ارسال ثبت شد');
}

async function confirmResetInvoiceSend() {
  if (updatingSendStatus.value || !invoiceToResetSend.value || !sendTargetList.value) return;
  updatingSendStatus.value = true;
  const result = await draftStore.updateInvoiceSendStatus(sendTargetList.value.id, invoiceToResetSend.value.id, {
    send_status: 'NOT_SENT',
    channel: 'MANUAL',
    sent_at: new Date().toISOString(),
    notes: 'وضعیت ارسال با تأیید کاربر لغو شد'
  });
  updatingSendStatus.value = false;
  if (!result.success) return toast.error(result.message);
  sendInvoice.value = result.data.invoice;
  invoiceToResetSend.value = null;
  toast.success('فاکتور به وضعیت ارسال‌نشده برگشت');
}

function closeInvoiceSendModal() {
  if (updatingSendStatus.value) return;
  showInvoiceSendModal.value = false;
  sendTargetList.value = null;
  sendInvoice.value = null;
  invoiceToResetSend.value = null;
}

async function openSettlement(list) {
  setActionLoading(list, 'settlement');
  const result = await draftStore.getSettlement(list.id);
  setActionLoading();
  if (!result.success) return toast.error(result.message);
  settlementSummary.value = result.data;
  showSettlementModal.value = true;
}

async function handleRecordPayment(payload) {
  if (settlementSaving.value) return;
  settlementSaving.value = true;
  const result = await draftStore.recordPayment(settlementSummary.value.list.id, payload);
  settlementSaving.value = false;
  if (!result.success) return toast.error(result.message);
  settlementSummary.value = result.data;
  toast.success('پرداخت ثبت شد');
}

async function handleVoidPayment(paymentId) {
  if (settlementSaving.value) return;
  settlementSaving.value = true;
  const result = await draftStore.voidPayment(settlementSummary.value.list.id, paymentId);
  settlementSaving.value = false;
  if (!result.success) return toast.error(result.message);
  settlementSummary.value = result.data;
  toast.success('پرداخت باطل شد و وضعیت تسویه دوباره محاسبه شد');
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString('fa-IR');
}

function formatCurrency(value) {
  return `${formatNumber(value)} تومان`;
}

function hasIssuedInvoice(list) {
  return ['PARTIALLY_ISSUED', 'ISSUED'].includes(list.invoice_status);
}

function formatDate(value) {
  if (!value) return '—';
  return toPersianDate(String(value).slice(0, 10));
}
</script>

<style scoped>
.lists-panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.lists-heading-search {
  width: min(32rem, 50%);
  min-width: 18rem;
}

@media (max-width: 767px) {
  .lists-panel-heading {
    flex-wrap: wrap;
  }

  .lists-heading-search {
    width: 100%;
    min-width: 0;
  }
}

.delivery-lists-table {
  overflow-x: hidden;
}

.delivery-lists-table :deep(.delivery-list-row) {
  cursor: pointer;
}

.delivery-lists-table :deep(.delivery-list-row:focus-visible) {
  outline: 2px solid #0f766e;
  outline-offset: -2px;
}

.delivery-lists-table :deep(.app-table) {
  table-layout: fixed;
}

.delivery-lists-table :deep(.app-table th),
.delivery-lists-table :deep(.app-table td) {
  overflow-wrap: anywhere;
  padding-right: 0.5rem;
  padding-left: 0.5rem;
}

.delivery-lists-table :deep(.app-table th:nth-child(1)),
.delivery-lists-table :deep(.app-table td:nth-child(1)) {
  width: 4%;
}

.delivery-lists-table :deep(.app-table th:nth-child(2)),
.delivery-lists-table :deep(.app-table td:nth-child(2)) {
  width: 17%;
}

.delivery-lists-table :deep(.app-table th:nth-child(3)),
.delivery-lists-table :deep(.app-table td:nth-child(3)) {
  width: 10%;
}

.delivery-lists-table :deep(.app-table th:nth-child(4)),
.delivery-lists-table :deep(.app-table td:nth-child(4)) {
  width: 10%;
}

.delivery-lists-table :deep(.app-table th:nth-child(5)),
.delivery-lists-table :deep(.app-table td:nth-child(5)) {
  width: 9%;
}

.delivery-lists-table :deep(.app-table th:nth-child(6)),
.delivery-lists-table :deep(.app-table td:nth-child(6)) {
  width: 9%;
}

.delivery-lists-table :deep(.app-table th:nth-child(7)),
.delivery-lists-table :deep(.app-table td:nth-child(7)) {
  width: 11%;
}

.delivery-lists-table :deep(.app-table th:nth-child(8)),
.delivery-lists-table :deep(.app-table td:nth-child(8)) {
  width: 16%;
}

.delivery-lists-table :deep(.app-table th:nth-child(9)),
.delivery-lists-table :deep(.app-table td:nth-child(9)) {
  width: 14%;
}

.delivery-list-actions {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: center;
  gap: .4rem;
  white-space: nowrap;
}

.delivery-list-actions :deep(.app-icon-button) {
  width: 2.35rem;
  height: 2.35rem;
  flex: 0 0 2.35rem;
}

.delivery-lists-table :deep(.app-status-button),
.delivery-lists-table :deep(.app-status-badge) {
  max-width: 100%;
  white-space: normal;
  text-align: center;
  line-height: 1.35;
}

@media (max-width: 1599px) and (pointer: coarse) {
  .delivery-lists-table :deep(.app-table th),
  .delivery-lists-table :deep(.app-table td) {
    padding-right: 0.25rem;
    padding-left: 0.25rem;
    font-size: 0.75rem;
  }

  .delivery-lists-table :deep(.app-table th) {
    font-size: 0.68rem;
  }

  .delivery-lists-table :deep(.app-status-button),
  .delivery-lists-table :deep(.app-status-badge) {
    padding-right: 0.25rem;
    padding-left: 0.25rem;
    font-size: 0.68rem;
  }

  .delivery-list-actions {
    gap: 0.2rem;
  }

  .delivery-list-actions :deep(.app-icon-button) {
    width: 2rem;
    height: 2rem;
    flex-basis: 2rem;
  }
}
</style>
