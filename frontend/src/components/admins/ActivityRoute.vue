<template>
  <div class="ops-page space-y-5" dir="rtl">

    <section class="ops-panel">
      <header class="ops-hero"><span class="ops-eyebrow">مدیریت / ردیابی عملیات</span>
        <h1 class="ops-title">تاریخچه عملیات</h1></header>
      <nav class="activity-tabs" aria-label="نمای تاریخچه">
        <button v-for="tab in tabs" :key="tab.value" type="button" :class="{ active: scope === tab.value }" @click="scope = tab.value; changeFilter()">{{ tab.label }}</button>
      </nav>
      <div class="ops-toolbar activity-filters">
        <label v-if="scope === 'today' || scope === 'shift'" class="app-filter-field"><span class="app-filter-label">روز</span><JalaliDatePicker v-model="day" input-class="app-filter-control" /></label>
        <template v-else><label class="app-filter-field"><span class="app-filter-label">از تاریخ</span><JalaliDatePicker v-model="fromDay" input-class="app-filter-control" /></label>
        <label class="app-filter-field"><span class="app-filter-label">تا تاریخ</span><JalaliDatePicker v-model="toDay" input-class="app-filter-control" /></label></template>
        <label class="app-filter-field"><span class="app-filter-label">کاربر</span><select v-model="actorId" class="app-filter-control"><option value="">همه کاربران</option><option v-for="user in users" :key="user.id" :value="String(user.id)">{{ user.name }}</option></select></label>
        <label v-if="scope !== 'shift'" class="app-filter-field"><span class="app-filter-label">موضوع</span><select v-model="entityType" class="app-filter-control"><option value="">همه موضوع‌ها</option><option v-for="(name, key) in entityNames" :key="key" :value="key">{{ name }}</option></select></label>
        <label v-if="scope !== 'shift'" class="app-filter-field activity-search"><span class="app-filter-label">جست‌وجو</span><input v-model.trim="search" class="app-filter-control" placeholder="مشتری، شماره لیست یا فاکتور" maxlength="100" /></label>
      </div>
      <div class="ops-content">
      <p v-if="error" class="mt-3 text-rose-700" role="alert">{{ error }}</p>
      <template v-if="scope === 'shift'">
        <div class="ops-metrics"><div class="ops-metric"><span class="ops-metric__label">تحویل‌ها</span><strong class="ops-metric__value">{{ shiftDelivered.toLocaleString('fa-IR') }}</strong></div><div class="ops-metric ops-metric--blue"><span class="ops-metric__label">دریافت‌ها</span><strong class="ops-metric__value">{{ shiftReceived.toLocaleString('fa-IR') }}</strong></div></div>
        <p v-if="!actorId" class="ops-empty">برای دیدن کارهای روزانه، یک کاربر انتخاب کنید.</p>
        <div v-else class="ops-table-wrap"><table class="ops-table"><thead><tr><th>زمان</th><th>عملیات</th><th>مشتری</th><th>لیست</th></tr></thead><tbody><tr v-for="row in shiftRows" :key="`${row.action}-${row.list_id}-${row.occurred_at}`"><td>{{ dateTime(row.occurred_at) }}</td><td>{{ row.action === 'DELIVERY' ? 'تحویل' : 'دریافت' }}</td><td>{{ row.customer_name || '—' }}</td><td><router-link class="activity-link" :to="`/lists/${row.list_id}`">{{ row.list_number || row.list_id }}</router-link></td></tr><tr v-if="!shiftRows.length"><td colspan="4" class="ops-empty">عملیاتی در این روز ثبت نشده است.</td></tr></tbody></table></div>
      </template>
      <template v-else>
      <div class="ops-metrics"><div v-for="metric in metrics" :key="metric.label" class="ops-metric"><span class="ops-metric__label">{{ metric.label }}</span><strong class="ops-metric__value">{{ metric.value.toLocaleString('fa-IR') }}</strong></div></div>
      <div class="ops-table-wrap"><table class="ops-table">
        <thead><tr class="border-b text-right"><th class="p-2">زمان</th><th class="p-2">کاربر</th>
          <th class="p-2">رویداد</th><th class="p-2">رکورد</th><th class="p-2">جزئیات</th><th class="p-2">بازیابی</th></tr></thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id" class="align-top">
            <td class="p-2 whitespace-nowrap">{{ dateTime(row.created_at) }}</td>
            <td class="p-2">{{ row.actor_name || 'سیستم' }}</td>
            <td class="p-2"><strong>{{ eventTitle(row) }}</strong><small class="activity-action">{{ actionNames[row.action] || row.action }}</small></td>
            <td class="p-2"><router-link v-if="targetPath(row)" class="activity-link" :to="targetPath(row)">{{ targetName(row) }}</router-link><span v-else>{{ targetName(row) }}</span></td>
            <td class="p-2"><details v-if="detail(row).length" class="activity-details">
              <summary>تغییرات</summary>
              <ul><li v-for="(line, index) in detail(row)" :key="index">{{ line }}</li></ul>
            </details></td>
            <td class="p-2"><button v-if="row.can_restore" type="button" class="text-emerald-700 underline"
              @click="restoreTarget = row">بازیابی</button>
              <span v-else-if="restorableActions.includes(row.action)" class="activity-unavailable">غیرفعال<small>{{ restoreReason(row) }}</small></span></td>
          </tr>
          <tr v-if="!rows.length"><td colspan="6" class="ops-empty">رویدادی پیدا نشد.</td></tr>
        </tbody>
      </table></div>
      <div class="mt-4 flex items-center gap-3">
        <button class="app-button-secondary" :disabled="page <= 1 || loading" @click="changePage(page - 1)">قبلی</button>
        <span>صفحه {{ page }} از {{ Math.max(1, Math.ceil(total / 100)) }}</span>
        <button class="app-button-secondary" :disabled="page * 100 >= total || loading" @click="changePage(page + 1)">بعدی</button>
      </div>
      </template>
      </div>
    </section>
    <ConfirmModal :is-open="Boolean(restoreTarget)" title="بازیابی عملیات"
      :message="`آیا ${targetName(restoreTarget)} بازیابی شود؟${restoreTarget?.action === 'VOID_CUSTOMER_PAYMENT' ? ' پرداخت بازیابی‌شده به بدهی‌های باز فعلی اختصاص می‌یابد.' : ''}`"
      confirm-text="بازیابی" :loading="loading" @confirm="restore" @cancel="restoreTarget = null" />
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import api from '../../utils/api';

import ConfirmModal from '../ConfirmModal.vue';
import JalaliDatePicker from '../JalaliDatePicker.vue';
import { getCurrentPersianDate, toGregorianDate } from '../../utils/dateConverter';
import { getApiErrorMessage } from '../../utils/apiError';
import { restoreTableViewState, persistTableViewState } from '../../composables/useTableViewState';

const rows = ref([]);
const error = ref('');
const page = ref(1);
const total = ref(0);
const day = ref('');
const loading = ref(false);
const restoreTarget = ref(null);
const today = getCurrentPersianDate();
day.value = `${today.year}/${String(today.month).padStart(2, '0')}/${String(today.day).padStart(2, '0')}`;
const scope = ref('today');
const tabs = [{ value: 'today', label: 'امروز' }, { value: 'deleted', label: 'حذف و ابطال' },
  { value: 'all', label: 'همه عملیات' }, { value: 'shift', label: 'گزارش شیفت کاربر' }];
const fromDay = ref('');
const toDay = ref('');
const actorId = ref('');
const entityType = ref('');
const search = ref('');
const tableViewFields = { scope, day, fromDay, toDay, actorId, entityType, search, page };
restoreTableViewState('activity', tableViewFields);
persistTableViewState('activity', tableViewFields);
const users = ref([]);
const summary = ref({});
const shiftRows = ref([]);
const shiftDelivered = ref(0);
const shiftReceived = ref(0);
const metrics = computed(() => [
  { label: 'تحویل‌ها', value: Number(summary.value.FINALIZE_DELIVERY || 0) },
  { label: 'دریافت‌ها', value: Number(summary.value.RECORD_RETURN || 0) },
  { label: 'فاکتورها', value: Number(summary.value.ISSUE_INVOICE || 0) },
  { label: 'پرداخت‌ها', value: Number(summary.value.RECORD_PAYMENT || 0) + Number(summary.value.RECORD_CUSTOMER_PAYMENT || 0) },
  { label: 'حذف و ابطال', value: restorableActions.reduce((sum, action) => sum + Number(summary.value[action] || 0), 0) }
]);
const restorableActions = ['ARCHIVE_DELIVERY_LIST', 'DELETE_LEGACY_INVOICE', 'DELETE_CUSTOMER',
  'VOID_CUSTOMER_PAYMENT', 'VOID_PAYMENT', 'DELETE_INVOICE', 'DELETE_REPAIRER', 'DELETE_DAMAGED_ASSET',
  'DELETE_PRODUCT', 'DELETE_PRODUCT_CATEGORY', 'DELETE_ADMIN'];
const actionNames = {
  CREATE_PRODUCT: 'ایجاد کالا', UPDATE_PRODUCT: 'ویرایش کالا', DELETE_PRODUCT: 'حذف کالا', RESTORE_PRODUCT: 'بازیابی کالا',
  CREATE_PRODUCT_CATEGORY: 'ایجاد دسته‌بندی', UPDATE_PRODUCT_CATEGORY: 'ویرایش دسته‌بندی',
  DELETE_PRODUCT_CATEGORY: 'حذف دسته‌بندی', RESTORE_PRODUCT_CATEGORY: 'بازیابی دسته‌بندی',
  CREATE_PRICE_VERSION: 'ایجاد نسخه قیمت',
  CREATE_BANK_ACCOUNT: 'ایجاد حساب بانکی', UPDATE_BANK_ACCOUNT: 'تغییر وضعیت حساب بانکی',
  CREATE_ADMIN: 'ایجاد کاربر', UPDATE_ADMIN: 'ویرایش کاربر', UPDATE_ADMIN_STATUS: 'تغییر وضعیت کاربر',
  DELETE_ADMIN: 'حذف کاربر', RESTORE_ADMIN: 'بازیابی کاربر',
  ARCHIVE_DELIVERY_LIST: 'آرشیو لیست', RESTORE_DELIVERY_LIST: 'بازیابی لیست',
  DELETE_LEGACY_INVOICE: 'حذف فاکتور قدیمی', RESTORE_LEGACY_INVOICE: 'بازیابی فاکتور قدیمی',
  CREATE_LEGACY_INVOICE: 'ساخت فاکتور قدیمی', UPDATE_LEGACY_INVOICE: 'ویرایش فاکتور قدیمی',
  UPDATE_LEGACY_INVOICE_STATUS: 'تغییر وضعیت فاکتور قدیمی',
  DELETE_INVOICE: 'حذف فاکتور', RESTORE_INVOICE: 'بازیابی فاکتور',
  ISSUE_INVOICE: 'ثبت فاکتور', UPDATE_INVOICE: 'ویرایش فاکتور',
  DELETE_CUSTOMER: 'حذف مشتری', RESTORE_CUSTOMER: 'بازیابی مشتری',
  RECORD_CUSTOMER_PAYMENT: 'ثبت پرداخت مشتری', VOID_CUSTOMER_PAYMENT: 'ابطال پرداخت مشتری',
  RESTORE_CUSTOMER_PAYMENT: 'بازیابی پرداخت مشتری',
  DELETE_REPAIRER: 'حذف تعمیرکننده', RESTORE_REPAIRER: 'بازیابی تعمیرکننده',
  DELETE_DAMAGED_ASSET: 'حذف پرونده خسارت', RESTORE_DAMAGED_ASSET: 'بازیابی پرونده خسارت',
  RECORD_PAYMENT: 'ثبت پرداخت', VOID_PAYMENT: 'ابطال پرداخت', RESTORE_PAYMENT: 'بازیابی پرداخت',
  CREATE_DELIVERY_LIST: 'ایجاد پیش‌نویس', UPDATE_DELIVERY_LIST: 'ویرایش لیست',
  FINALIZE_DELIVERY: 'ثبت تحویل', PREPARE_PROFORMA: 'آماده‌سازی پیش‌فاکتور',
  RECORD_RETURN: 'ثبت بازگشت', UPDATE_RETURN_EVENT: 'اصلاح بازگشت',
  EXCLUDE_INVOICE_ITEMS: 'کنار گذاشتن اقلام از فاکتور',
  MARK_INVOICE_SENT: 'ثبت ارسال فاکتور', MARK_INVOICE_NOT_SENT: 'لغو وضعیت ارسال فاکتور',
  EITAA_SEND_ATTEMPT: 'تلاش ارسال به ایتا', EITAA_SEND_REJECTED: 'رد ارسال ایتا',
  CONFIRM_EITAA_ISSUE: 'تأیید صدور در ایتا',
  UPDATE_BILLING_CUTOFF: 'ویرایش ساعت محاسبه اجاره',
  UPDATE_GENERAL_SETTINGS: 'ویرایش تنظیمات مجموعه',
  RECALCULATE_NIGHT_BEFORE: 'اصلاح محاسبه شب قبل'
};
const entityNames = { PRODUCT: 'کالا', PRODUCT_CATEGORY: 'دسته‌بندی', PRICE_VERSION: 'نسخه قیمت', ADMIN: 'کاربر', BANK_ACCOUNT: 'حساب بانکی',
  DELIVERY_LIST: 'لیست', INVOICE: 'فاکتور', CUSTOMER: 'مشتری', PAYMENT: 'پرداخت',
  CUSTOMER_PAYMENT: 'پرداخت مشتری', REPAIRER: 'تعمیرکننده', DAMAGED_ASSET: 'پرونده خسارت' };
function dateTime(value) {
  if (!value) return '—';
  const timestamp = String(value).replace(' ', 'T');
  const parsed = new Date(/([Zz]|[+-]\d{2}:\d{2})$/.test(timestamp) ? timestamp : `${timestamp}Z`);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat('fa-IR', {
    timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short'
  }).format(parsed);
}
const fieldNames = { status: 'وضعیت', list_number: 'شماره لیست', customer_name: 'مشتری',
  product_name_snapshot: 'محصول', delivered_quantity: 'تعداد تحویل', archived: 'آرشیو',
  amount_toman: 'مبلغ', final_amount_toman: 'مبلغ نهایی', notes: 'توضیحات',
  delivered_at: 'زمان تحویل', returned_at: 'زمان بازگشت', name: 'نام',
  invoice_number: 'شماره فاکتور', payment_method: 'روش پرداخت', bank_account_name: 'حساب مقصد' };
const parse = (value) => { try { return value ? JSON.parse(value) : null; } catch { return null; } };
const readable = (value) => value === true ? 'بله' : value === false ? 'خیر'
  : value == null ? 'خالی' : Array.isArray(value) ? `${value.length.toLocaleString('fa-IR')} مورد`
    : typeof value === 'object' ? 'جزئیات ثبت‌شده' : String(value);
function targetName(row) {
  if (!row) return 'این مورد';
  if (row.invoice_number) return `فاکتور ${row.invoice_number}`;
  if (row.list_number) return `لیست ${row.list_number}${row.customer_name ? ` · ${row.customer_name}` : ''}`;
  if (row.customer_name) return row.customer_name;
  if (row.product_name) return row.product_name;
  const data = parse(row.after_json) || parse(row.before_json) || {};
  return data.name || data.customer_name || data.product_name_snapshot || data.invoice_number
    || `${entityNames[row.entity_type] || 'رکورد'} ${row.entity_id}`;
}
function targetPath(row) {
  if (!row) return '';
  if (row.related_list_id && row.action !== 'ARCHIVE_DELIVERY_LIST') return `/lists/${row.related_list_id}`;
  if (row.entity_type === 'DELIVERY_LIST' && row.action !== 'ARCHIVE_DELIVERY_LIST') return `/lists/${row.entity_id}`;
  if (row.entity_type === 'CUSTOMER' && row.action !== 'DELETE_CUSTOMER') return `/customer/${row.entity_id}`;
  if (row.entity_type === 'PRODUCT' && row.action !== 'DELETE_PRODUCT') return '/products/manage';
  if (row.entity_type === 'ADMIN' && row.action !== 'DELETE_ADMIN') return '/admins';
  return '';
}
function eventTitle(row) {
  const name = actionNames[row.action] || row.action;
  if (row.action === 'RECORD_RETURN') {
    const items = parse(row.after_json)?.items || [];
    const count = items.reduce((sum, item) => sum + Number(item.healthy_quantity || 0) + Number(item.damaged_quantity || 0), 0);
    if (count) return `دریافت ${count.toLocaleString('fa-IR')} قلم · ${targetName(row)}`;
  }
  return `${name} · ${targetName(row)}`;
}
function restoreReason(row) {
  return row.action === 'DELETE_INVOICE' ? 'بازیابی به وضعیت لیست و اطلاعات فاکتور وابسته است'
    : 'رکورد بازیابی شده یا پیش‌نیازهای بازیابی آن دیگر برقرار نیست';
}
function detail(row) {
  const before = parse(row.before_json) || {};
  const after = parse(row.after_json) || {};
  const metadata = parse(row.metadata_json) || {};
  const lines = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (!(key in fieldNames) || JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    lines.push(`${fieldNames[key]}: ${readable(before[key])} ← ${readable(after[key])}`);
  }
  for (const [key, value] of Object.entries(metadata)) {
    if (key in fieldNames && value != null) lines.push(`${fieldNames[key]}: ${readable(value)}`);
  }
  return lines;
}
let requestId = 0;
async function load() {
  const currentRequest = ++requestId;
  loading.value = true;
  try {
    if (scope.value === 'shift') {
      if (!actorId.value || !day.value) { shiftRows.value = []; shiftDelivered.value = 0; shiftReceived.value = 0; return; }
      const { data } = await api.get('/activity/shift', { params: { user_id: actorId.value, day: day.value } });
      if (currentRequest !== requestId) return;
      shiftRows.value = data.rows || [];
      shiftDelivered.value = data.delivered || 0;
      shiftReceived.value = data.received || 0;
      error.value = '';
      return;
    }
    const params = { page: page.value, kind: scope.value === 'deleted' ? 'deleted' : 'all',
      ...(scope.value === 'today' && day.value ? { day: toGregorianDate(day.value) } : {}),
      ...(scope.value !== 'today' && fromDay.value ? { from: toGregorianDate(fromDay.value) } : {}),
      ...(scope.value !== 'today' && toDay.value ? { to: toGregorianDate(toDay.value) } : {}),
      ...(actorId.value ? { actor_id: actorId.value } : {}),
      ...(entityType.value ? { entity_type: entityType.value } : {}),
      ...(search.value ? { search: search.value } : {}) };
    const { data } = await api.get('/activity', { params });
    if (currentRequest !== requestId) return;
    rows.value = data.rows || [];
    total.value = data.total || 0;
    users.value = data.users || [];
    summary.value = data.summary || {};
    error.value = '';
  } catch (cause) { if (currentRequest === requestId) error.value = getApiErrorMessage(cause, 'دریافت تاریخچه انجام نشد'); }
  finally { if (currentRequest === requestId) loading.value = false; }
}
async function changePage(next) { page.value = next; await load(); }
async function changeFilter() { page.value = 1; await load(); }
async function restore() {
  const row = restoreTarget.value;
  if (!row || loading.value) return;
  const paths = {
    ARCHIVE_DELIVERY_LIST: `/delivery-lists/${row.entity_id}/restore`,
    DELETE_LEGACY_INVOICE: `/invoices/${row.entity_id}/restore`,
    DELETE_CUSTOMER: `/customers/${row.entity_id}/restore`,
    VOID_CUSTOMER_PAYMENT: `/customers/payments/${row.entity_id}/restore`,
    VOID_PAYMENT: `/delivery-lists/${row.related_list_id}/payments/${row.entity_id}/restore`,
    DELETE_INVOICE: `/delivery-lists/${row.related_list_id}/invoices/${row.entity_id}/restore`,
    DELETE_REPAIRER: `/damaged-assets/repairers/${row.entity_id}/restore`,
    DELETE_DAMAGED_ASSET: `/damaged-assets/${row.entity_id}/restore`,
    DELETE_PRODUCT: `/products/${row.entity_id}/restore`,
    DELETE_PRODUCT_CATEGORY: `/products/categories/${row.entity_id}/restore`,
    DELETE_ADMIN: `/admins/${row.entity_id}/restore`
  };
  loading.value = true;
  try {
    await api.post(paths[row.action]);
    restoreTarget.value = null;
    await load();
  } catch (cause) { error.value = getApiErrorMessage(cause, 'بازیابی انجام نشد'); }
  finally { loading.value = false; }
}
onMounted(load);
watch([day, fromDay, toDay, actorId, entityType], () => { page.value = 1; load(); });
let searchTimer;
watch(search, () => { clearTimeout(searchTimer); searchTimer = setTimeout(changeFilter, 300); });
</script>

<style scoped>
.activity-details { min-width: 13rem; max-width: 24rem; }
.activity-details summary { width: fit-content; cursor: pointer; color: #0c7665; font-weight: 700; }
.activity-details ul { display: grid; gap: .4rem; margin-top: .55rem; padding: .7rem .9rem; border: 1px solid #dcebe3; border-radius: .7rem; background: #f4faf6; color: #365449; font-size: .79rem; }
.activity-details li { list-style: none; overflow-wrap: anywhere; }
.activity-tabs { display:flex; flex-wrap:wrap; gap:.45rem; padding:.9rem 1.25rem 0; }
.activity-tabs button { padding:.55rem .85rem; border:1px solid #dce8df; border-radius:.6rem; color:#365449; font-size:.78rem; font-weight:800; }
.activity-tabs button.active { background:#087c62; border-color:#087c62; color:#fff; }
.activity-filters { flex-wrap:wrap; }
.activity-search { min-width:15rem; flex:1; }
.activity-link { color:#087c62; font-weight:800; text-decoration:underline; }
.activity-action { display:block; margin-top:.2rem; color:#64748b; font-size:.7rem; }
.activity-unavailable { color:#64748b; font-size:.72rem; cursor:help; }
.activity-unavailable small { display:block; max-width:12rem; margin-top:.2rem; line-height:1.6; }
.ops-table td, .ops-table th { padding:.7rem; }
</style>
