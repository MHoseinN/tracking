<template>
  <div>
    <AppRouteHeader>
      <button type="button" class="app-button-primary w-full" :disabled="loading || saving" @click="openConfirm">
        ذخیره تنظیمات
      </button>
      <button type="button" class="app-button-secondary w-full" :disabled="backupLoading" @click="showBackupConfirm = true">
        {{ backupLoading ? 'در حال تهیه بکاپ...' : 'دریافت فایل بکاپ' }}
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

      <div class="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-5">
        <h3 class="font-black text-amber-950">پشتیبان‌گیری اطلاعات</h3>
        <p class="mt-2 text-sm leading-7 text-amber-800">هر روز ساعت ۱۲ ظهر به وقت تهران از تمام اطلاعات و هر بخش به‌صورت جداگانه پشتیبان گرفته می‌شود. بک‌آپ‌ها در پوشه backend/data/backups/daily ذخیره می‌شوند.</p>
        <button type="button" class="app-button-secondary mt-4" :disabled="backupLoading" @click="showBackupConfirm = true">ایجاد نسخه پشتیبان</button>
        <div v-if="backupInfo.days.length" class="mt-5 space-y-3">
          <div v-for="day in backupInfo.days" :key="day.day" class="rounded-lg border border-amber-200 bg-white p-3">
            <p class="font-bold text-slate-900">{{ day.day }}</p>
            <div class="mt-2 flex flex-wrap gap-2">
              <button v-for="file in day.files" :key="file" type="button" class="app-button-secondary text-sm" @click="downloadBackup(day.day, file)">
                {{ file === 'full.db' ? 'دیتابیس کامل' : groupLabel(file.replace('.json', '')) }}
              </button>
            </div>
          </div>
        </div>
        <p v-else class="mt-4 text-sm text-amber-800">هنوز فایل پشتیبانی ثبت نشده است.</p>
        <div class="mt-6 rounded-lg border border-amber-300 bg-white p-4">
          <h4 class="font-bold text-slate-900">بازیابی اطلاعات از فایل</h4>
          <p class="mt-1 text-sm text-slate-600">فایل JSON هر بخش یا فایل کامل JSON/DB را انتخاب کنید. رکوردهای هم‌شناسه به‌روزرسانی و رکوردهای دیگر اضافه می‌شوند. اطلاعات فعلی دیگر حذف نمی‌شوند.</p>
          <input type="file" accept=".json,.db,application/json" class="mt-3 block w-full text-sm" @change="selectImportFile" />
          <p v-if="importFile" class="mt-2 text-sm">{{ importFile.name }}</p>
          <button type="button" class="app-button-secondary mt-3" :disabled="!importFile || importLoading" @click="showImportConfirm = true">{{ importLoading ? 'در حال بازیابی...' : 'بارگذاری و بازیابی' }}</button>
        </div>
      </div>
    </section>

    <ConfirmModal :is-open="showConfirm" title="ذخیره تنظیمات مجموعه"
      :message="`نام «${collectionName || 'نامشخص'}» و ساعت مرزی ${billingCutoffTime || 'نامشخص'} ذخیره شوند؟`"
      :loading="saving" confirm-text="بله، ذخیره شود" loading-text="در حال ذخیره..."
      @confirm="saveSettings" @cancel="showConfirm = false" />
    <ConfirmModal :is-open="showBackupConfirm" title="ایجاد نسخه پشتیبان"
      message="از اطلاعات فعلی سیستم یک فایل پشتیبان جدید ساخته شود؟"
      :loading="backupLoading" confirm-text="بله، بکاپ ساخته شود" loading-text="در حال تهیه بکاپ..."
      @confirm="createBackup" @cancel="showBackupConfirm = false" />
    <ConfirmModal :is-open="showImportConfirm" title="بازیابی اطلاعات"
      :message="`اطلاعات فایل «${importFile?.name || ''}» روی دیتابیس اصلی ثبت شود؟ پیش از اعمال، یک نسخه ایمنی ساخته می‌شود.`"
      :loading="importLoading" confirm-text="بله، بازیابی شود" loading-text="در حال بازیابی..."
      @confirm="restoreFile" @cancel="showImportConfirm = false" />
  </div>
</template>

<script setup>
import AppRouteHeader from '../ui/AppRouteHeader.vue';
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useToast } from 'vue-toastification';
import AppContentState from '../AppContentState.vue';
import ConfirmModal from '../ConfirmModal.vue';
import TimePicker24 from '../TimePicker24.vue';
import { settingsService } from '../../modules/settings/api/settings.service';
import { systemService } from '../../modules/system/api/system.service';
import { getApiErrorMessage } from '../../utils/apiError';

const router = useRouter();
const toast = useToast();
const loading = ref(true);
const saving = ref(false);
const showConfirm = ref(false);
const showBackupConfirm = ref(false);
const backupLoading = ref(false);
const backupInfo = ref({ groups: [], days: [] });
const importFile = ref(null);
const importLoading = ref(false);
const showImportConfirm = ref(false);
const billingCutoffTime = ref('11:00');
const collectionName = ref('');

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

async function refreshBackups() {
  backupInfo.value = (await systemService.getBackups()).data;
}

function groupLabel(id) {
  return backupInfo.value.groups.find(group => group.id === id)?.label || id;
}

async function downloadBackup(day, file) {
  try {
    const response = await systemService.downloadBackup(day, file);
    const url = URL.createObjectURL(response.data);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${day}-${file}`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) { toast.error(getApiErrorMessage(error, 'دریافت فایل انجام نشد')); }
}

function selectImportFile(event) {
  importFile.value = event.target.files?.[0] || null;
}

async function restoreFile() {
  if (!importFile.value || importLoading.value) return;
  importLoading.value = true;
  try {
    const response = await systemService.importBackup(importFile.value);
    showImportConfirm.value = false;
    importFile.value = null;
    toast.success(`${groupLabel(response.data.group)} بازیابی شد`);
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
    const response = await systemService.createManualBackup();
    showBackupConfirm.value = false;
    toast.success(response?.data?.fileName ? `فایل پشتیبان ${response.data.fileName} ساخته شد` : 'نسخه پشتیبان ساخته شد');
    await refreshBackups();
  } catch (error) {
    toast.error(getApiErrorMessage(error, 'تهیه نسخه پشتیبان انجام نشد'));
  } finally { backupLoading.value = false; }
}
</script>
