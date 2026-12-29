<template>
  <div>
    <AppRouteHeader>
      <button type="button" class="app-button-primary w-full" :disabled="loading || saving" @click="openConfirm">
        ذخیره تنظیمات
      </button>
      <button type="button" class="app-button-secondary w-full" @click="router.push('/home')">بازگشت</button>
    </AppRouteHeader>

    <AppContentState v-if="loading" loading message="در حال دریافت تنظیمات..." />
    <section v-else class="app-panel p-6">
      <h2 class="text-xl font-black text-slate-900">تنظیمات مجموعه و محاسبه فاکتور</h2>

      <div class="mt-6 space-y-6 rounded-lg border border-emerald-200 bg-emerald-50 p-5">
        <label class="block max-w-xl space-y-2">
          <span class="text-sm font-bold text-emerald-950">نام مجموعه</span>
          <input v-model.trim="collectionName" type="text" maxlength="120"
            class="h-12 w-full rounded-lg border border-emerald-200 bg-white px-4 text-base font-bold text-emerald-950"
            placeholder="نام مجموعه برای نمایش روی فاکتور" />
        </label>
        <label class="block max-w-xs space-y-2">
          <span class="text-sm font-bold text-emerald-950">ساعت مرزی</span>
          <TimePicker24 v-model="billingCutoffTime"
            input-class="h-12 border-emerald-200 bg-white text-lg font-bold text-emerald-950" />
        </label>
      </div>

      <section class="mt-8 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_20px_60px_-40px_rgba(15,23,42,0.45)]">
        <div class="relative overflow-hidden bg-slate-900 px-6 py-7 text-white sm:px-8">
          <div class="pointer-events-none absolute -left-12 -top-20 h-56 w-56 rounded-full border-[36px] border-emerald-400/10"></div>
          <div class="pointer-events-none absolute left-24 -bottom-28 h-48 w-48 rounded-full bg-emerald-400/10 blur-2xl"></div>
          <div class="relative flex items-center gap-4">
            <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-400/15 ring-1 ring-emerald-300/30">
              <svg class="h-6 w-6 text-emerald-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>
              </svg>
            </div>
            <div>
              <h3 class="text-xl font-black">پشتیبان‌گیری اطلاعات</h3>
              <p class="mt-1 text-sm text-slate-300">نسخه موردنظر را انتخاب و دریافت کنید.</p>
            </div>
          </div>
        </div>

        <div class="grid gap-5 p-5 sm:p-7 lg:grid-cols-[minmax(0,1.7fr)_minmax(240px,0.8fr)]">
          <form class="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6" @submit.prevent="confirmDownload">
            <div class="mb-6 flex items-center gap-3">
              <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3"/></svg>
              </span>
              <h4 class="text-base font-black text-slate-900">دریافت بکاپ</h4>
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <label class="block space-y-2">
                <span class="text-sm font-bold text-slate-600">تاریخ بکاپ</span>
                <CustomSelect v-model="selectedBackupDay" :options="backupDayOptions" placeholder="انتخاب تاریخ"
                  :disabled="!backupDayOptions.length" trigger-class="h-12 rounded-xl border border-slate-200 bg-slate-50 px-4 font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-200" />
              </label>
              <label class="block space-y-2">
                <span class="text-sm font-bold text-slate-600">محتوای بکاپ</span>
                <CustomSelect v-model="selectedBackupFile" :options="backupFileOptions" placeholder="انتخاب محتوا"
                  :disabled="!backupFileOptions.length" trigger-class="h-12 rounded-xl border border-slate-200 bg-slate-50 px-4 font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-200" />
              </label>
            </div>
            <div class="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-5">
              <p v-if="!backupDayOptions.length" class="ml-auto text-sm text-slate-500">هنوز بکاپی موجود نیست.</p>
              <button type="submit" class="app-button-primary min-w-[160px]" :disabled="!selectedBackupDay || !selectedBackupFile || downloadLoading">
                {{ downloadLoading ? 'در حال دریافت...' : 'تأیید و دریافت' }}
              </button>
            </div>
          </form>

          <div class="flex flex-col justify-between rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-5 sm:p-6">
            <div>
              <div class="mb-6 flex h-9 w-9 items-center justify-center rounded-xl bg-white text-emerald-700 shadow-sm">＋</div>
              <h4 class="text-base font-black text-slate-900">بکاپ جدید</h4>
              <p class="mt-2 text-sm leading-7 text-slate-600">از اطلاعات فعلی یک بکاپ کامل بسازید.</p>
            </div>
            <button type="button" class="app-button-secondary mt-6 w-full" :disabled="backupLoading" @click="showBackupConfirm = true">
              {{ backupLoading ? 'در حال ساخت...' : 'ساخت بکاپ کلی' }}
            </button>
          </div>
        </div>

        <div class="border-t border-slate-100 bg-slate-50/70 px-5 py-6 sm:px-7">
          <div class="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div class="min-w-0 flex-1">
              <h4 class="font-black text-slate-900">بازیابی از فایل</h4>
              <p class="mt-1 text-sm text-slate-500">بکاپ کامل جایگزین می‌شود؛ بکاپ هر بخش ادغام می‌شود.</p>
              <input ref="importInputRef" type="file" accept=".json,.db,application/json" class="mt-4 block w-full max-w-xl rounded-xl border border-dashed border-slate-300 bg-white p-3 text-sm text-slate-700 file:ml-4 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-4 file:py-2 file:font-bold file:text-emerald-800" @change="selectImportFile" />
            </div>
            <button type="button" class="app-button-secondary shrink-0" :disabled="!importFile || importLoading || importInspecting" @click="showImportConfirm = true">
              {{ importLoading ? 'در حال بازیابی...' : 'بازیابی فایل' }}
            </button>
          </div>
        </div>
      </section>
    </section>
    <BankAccountsPanel />

    <ConfirmModal :is-open="showConfirm" title="ذخیره تنظیمات مجموعه"
      :message="`نام «${collectionName || 'نامشخص'}» و ساعت مرزی ${billingCutoffTime || 'نامشخص'} ذخیره شوند؟`"
      :loading="saving" confirm-text="بله، ذخیره شود" loading-text="در حال ذخیره..."
      @confirm="saveSettings" @cancel="showConfirm = false" />
    <ConfirmModal :is-open="showBackupConfirm" title="ایجاد نسخه پشتیبان"
      message="از اطلاعات فعلی سیستم یک فایل پشتیبان جدید ساخته شود؟"
      :loading="backupLoading" confirm-text="بله، بکاپ ساخته شود" loading-text="در حال تهیه بکاپ..."
      @confirm="createBackup" @cancel="showBackupConfirm = false" />
    <ConfirmModal :is-open="showDownloadConfirm" title="دریافت بکاپ"
      :message="`بکاپ «${selectedBackupLabel}» برای تاریخ ${toPersianDate(selectedBackupDay)} دریافت شود؟`"
      :loading="downloadLoading" confirm-text="بله، دریافت شود" loading-text="در حال دریافت..."
      @confirm="downloadSelectedBackup" @cancel="showDownloadConfirm = false" />
    <ConfirmModal :is-open="showImportConfirm" :title="importMode === 'replace' ? 'بازیابی کامل دیتابیس' : 'بازیابی اطلاعات'"
      :message="importMode === 'replace'
        ? `تمام اطلاعات فعلی با فایل «${importFile?.name || ''}» جایگزین شود؟ پیش از اعمال، یک نسخه ایمنی ساخته می‌شود.`
        : `اطلاعات فایل «${importFile?.name || ''}» با دیتابیس فعلی ادغام شود؟ پیش از اعمال، یک نسخه ایمنی ساخته می‌شود.`"
      :loading="importLoading" :confirm-text="importMode === 'replace' ? 'بله، جایگزین شود' : 'بله، بازیابی شود'" loading-text="در حال بازیابی..."
      @confirm="restoreFile" @cancel="showImportConfirm = false" />
  </div>
</template>

<script setup>
import BankAccountsPanel from './BankAccountsPanel.vue';
import AppRouteHeader from '../ui/AppRouteHeader.vue';
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useToast } from 'vue-toastification';
import AppContentState from '../AppContentState.vue';
import ConfirmModal from '../ConfirmModal.vue';
import CustomSelect from '../CustomSelect.vue';
import TimePicker24 from '../TimePicker24.vue';
import { settingsService } from '../../modules/settings/api/settings.service';
import { systemService } from '../../modules/system/api/system.service';
import { getApiErrorMessage } from '../../utils/apiError';
import { toPersianDate } from '../../utils/dateConverter';

const router = useRouter();
const toast = useToast();
const loading = ref(true);
const saving = ref(false);
const showConfirm = ref(false);
const showBackupConfirm = ref(false);
const backupLoading = ref(false);
const backupInfo = ref({ groups: [], days: [] });
const selectedBackupDay = ref('');
const selectedBackupFile = ref('');
const showDownloadConfirm = ref(false);
const downloadLoading = ref(false);
const importFile = ref(null);
const importInputRef = ref(null);
const importMode = ref('merge');
const importInspecting = ref(false);
const importLoading = ref(false);
const showImportConfirm = ref(false);
const billingCutoffTime = ref('11:00');
const collectionName = ref('');
const backupDayOptions = computed(() => backupInfo.value.days.map(({ day }) => ({
  value: day, label: toPersianDate(day)
})));
const backupFileOptions = computed(() => {
  const files = backupInfo.value.days.find(({ day }) => day === selectedBackupDay.value)?.files || [];
  return [...files].sort((a, b) => {
    const rank = file => {
      const { group, extension } = backupFileDetails(file);
      return group === 'full' && extension === 'db' ? 0 : group === 'full' ? 1 : 2;
    };
    const aTime = backupFileDetails(a).stamp;
    const bTime = backupFileDetails(b).stamp;
    return rank(a) - rank(b) || bTime.localeCompare(aTime) || a.localeCompare(b);
  }).map(file => ({
    value: file,
    label: backupFileLabel(file)
  }));
});
const selectedBackupLabel = computed(() => backupFileOptions.value.find(({ value }) => value === selectedBackupFile.value)?.label || '');

watch(selectedBackupDay, syncSelectedBackupFile);

onMounted(async () => {
  try {
    const settings = (await settingsService.getSettings()).data;
    billingCutoffTime.value = settings.billing_cutoff_time || '11:00';
    collectionName.value = settings.collection_name || '';
    await refreshBackups();
  }
  catch (error) { toast.error(getApiErrorMessage(error, 'دریافت تنظیمات انجام نشد')); }
  finally { loading.value = false; }
});

async function refreshBackups({ selectLatest = false } = {}) {
  backupInfo.value = (await systemService.getBackups()).data;
  const days = backupInfo.value.days;
  if (selectLatest) selectedBackupFile.value = '';
  if (selectLatest || !days.some(({ day }) => day === selectedBackupDay.value)) {
    selectedBackupDay.value = days[0]?.day || '';
  }
  syncSelectedBackupFile();
}

function syncSelectedBackupFile() {
  const files = backupInfo.value.days.find(({ day }) => day === selectedBackupDay.value)?.files || [];
  if (!files.includes(selectedBackupFile.value)) {
    selectedBackupFile.value = backupFileOptions.value[0]?.value || '';
  }
}

function groupLabel(id) {
  return backupInfo.value.groups.find(group => group.id === id)?.label || id;
}

function backupFileDetails(file) {
  const match = /^(\d{8})-(\d{2})-(\d{2})(?:-(\d+))?-(full|products|customers|lists|invoices|damages|repairers|admins|manager)\.(db|json)$/.exec(file);
  if (match) return {
    group: match[5], extension: match[6],
    stamp: `${match[1]}${match[2]}${match[3]}${(match[4] || '').padStart(4, '0')}`,
    time: `${match[2]}:${match[3]}${match[4] ? ` (${match[4]})` : ''}`
  };
  return { group: file.replace(/\.(db|json)$/, ''), extension: file.split('.').pop(), stamp: '', time: '' };
}

function backupFileLabel(file) {
  const { group, extension, time } = backupFileDetails(file);
  const label = extension === 'db' ? 'بکاپ کلی (DB)' : group === 'full' ? 'تمام اطلاعات (JSON)' : groupLabel(group);
  return time ? `${label} · ${time}` : `${label} · قدیمی`;
}

function backupDownloadName(file, headers, day) {
  if (backupFileDetails(file).time) return file;
  const lastModified = headers?.get?.('last-modified') || headers?.['last-modified'];
  const modifiedAt = lastModified ? new Date(lastModified) : null;
  if (modifiedAt && !Number.isNaN(modifiedAt.getTime())) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-u-ca-persian', {
      timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(modifiedAt).map(part => [part.type, part.value]));
    return `${parts.year}${parts.month}${parts.day}-${parts.hour}-${parts.minute}-${file}`;
  }
  return `${toPersianDate(day).replace(/\D/g, '')}-${file}`;
}

function confirmDownload() {
  if (selectedBackupDay.value && backupFileOptions.value.some(({ value }) => value === selectedBackupFile.value)) {
    showDownloadConfirm.value = true;
  }
}

async function downloadSelectedBackup() {
  if (downloadLoading.value || !selectedBackupDay.value || !backupFileOptions.value.some(({ value }) => value === selectedBackupFile.value)) return;
  downloadLoading.value = true;
  try {
    const response = await systemService.downloadBackup(selectedBackupDay.value, selectedBackupFile.value);
    const url = URL.createObjectURL(response.data);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = backupDownloadName(selectedBackupFile.value, response.headers, selectedBackupDay.value);
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showDownloadConfirm.value = false;
  } catch (error) { toast.error(getApiErrorMessage(error, 'دریافت فایل انجام نشد')); }
  finally { downloadLoading.value = false; }
}

async function selectImportFile(event) {
  const file = event.target.files?.[0] || null;
  importFile.value = file;
  importMode.value = 'merge';
  if (!file) return;
  importInspecting.value = true;
  try {
    const header = String.fromCharCode(...new Uint8Array(await file.slice(0, 16).arrayBuffer()));
    if (header === 'SQLite format 3\0' || JSON.parse(await file.text()).group === 'full') {
      if (importFile.value === file) importMode.value = 'replace';
    }
  } catch (error) {
    if (importFile.value === file) {
      toast.error('فرمت فایل پشتیبان معتبر نیست');
      importFile.value = null;
      importInspecting.value = false;
      event.target.value = '';
    }
  } finally {
    if (importFile.value === file) importInspecting.value = false;
  }
}

async function restoreFile() {
  if (!importFile.value || importLoading.value) return;
  importLoading.value = true;
  try {
    const response = await systemService.importBackup(importFile.value);
    showImportConfirm.value = false;
    importFile.value = null;
    if (importInputRef.value) importInputRef.value.value = '';
    toast.success(response.data.message || `${groupLabel(response.data.group)} بازیابی شد`);
  } catch (error) { toast.error(getApiErrorMessage(error, 'بازیابی اطلاعات انجام نشد')); }
  finally { importLoading.value = false; }
}

function openConfirm() {
  if (collectionName.value.length < 2) return toast.error('نام مجموعه را وارد کنید');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(billingCutoffTime.value || '')) {
    return toast.error('ساعت مرزی معتبر وارد کنید');
  }
  showConfirm.value = true;
}

async function saveSettings() {
  if (saving.value) return;
  saving.value = true;
  try {
    const settings = (await settingsService.updateGeneralSettings({
      collection_name: collectionName.value,
      billing_cutoff_time: billingCutoffTime.value
    })).data;
    collectionName.value = settings.collection_name;
    billingCutoffTime.value = settings.billing_cutoff_time;
    showConfirm.value = false;
    toast.success('تنظیمات مجموعه ذخیره شد');
  } catch (error) {
    toast.error(getApiErrorMessage(error, 'ذخیره تنظیمات انجام نشد'));
  } finally {
    saving.value = false;
  }
}

async function createBackup() {
  if (backupLoading.value) return;
  backupLoading.value = true;
  try {
    await systemService.createManualBackup();
    showBackupConfirm.value = false;
    toast.success('بکاپ جدید ساخته شد');
    await refreshBackups({ selectLatest: true });
  } catch (error) {
    toast.error(getApiErrorMessage(error, 'تهیه نسخه پشتیبان انجام نشد'));
  } finally { backupLoading.value = false; }
}
</script>
