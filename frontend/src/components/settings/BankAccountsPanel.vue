<template>
  <section class="ops-panel mt-5" aria-label="حساب‌های مقصد واریز">
    <header class="ops-hero"><span class="ops-eyebrow">تنظیمات / مالی</span><h2 class="ops-title">حساب‌های مقصد واریز</h2><p class="ops-description">حساب‌های دریافت وجه را تعریف و وضعیت استفاده از آن‌ها را مدیریت کنید.</p></header>
    <form class="ops-toolbar" @submit.prevent="create">
      <label class="app-filter-field"><span class="app-filter-label">نام صاحب یا عنوان حساب</span>
        <input v-model.trim="label" class="app-filter-control" maxlength="100" required /></label>
      <label class="app-filter-field"><span class="app-filter-label">شماره یا توضیح حساب</span>
        <input v-model.trim="details" class="app-filter-control" maxlength="255" /></label>
      <button class="app-button-primary self-end" type="submit" :disabled="busy">افزودن حساب</button>
    </form>
    <div class="ops-content"><p v-if="error" class="mb-3 text-rose-700" role="alert">{{ error }}</p>
      <div class="ops-section"><div class="ops-section__head"><h3 class="ops-section__title">حساب‌های ثبت‌شده</h3><span class="ops-pill">{{ accounts.length.toLocaleString('fa-IR') }} حساب</span></div>
        <div v-for="account in accounts" :key="account.id" class="ops-account-row">
          <div><strong>{{ account.label }}</strong><p class="text-sm text-slate-500">{{ account.details || 'بدون توضیح' }}</p></div>
          <div class="flex items-center gap-3"><span class="ops-pill" :class="{ 'ops-pill--inactive': !account.is_active }">{{ account.is_active ? 'فعال' : 'غیرفعال' }}</span>
            <button type="button" class="app-button-secondary" :disabled="busy" @click="toggle(account)">{{ account.is_active ? 'غیرفعال‌کردن' : 'فعال‌کردن' }}</button></div>
        </div><p v-if="!accounts.length" class="ops-empty">هنوز حسابی ثبت نشده است.</p></div>
    </div>
  </section>
</template>
<script setup>
import { onMounted, ref } from 'vue';
import { settingsService } from '../../modules/settings/api/settings.service';
import { getApiErrorMessage } from '../../utils/apiError';
const accounts = ref([]);
const label = ref('');
const details = ref('');
const busy = ref(false);
const error = ref('');
async function load() { accounts.value = (await settingsService.getBankAccounts()).data; }
async function create() {
  busy.value = true; error.value = '';
  try { await settingsService.createBankAccount({ label: label.value, details: details.value }); label.value = ''; details.value = ''; await load(); }
  catch (cause) { error.value = getApiErrorMessage(cause, 'ثبت حساب انجام نشد'); }
  finally { busy.value = false; }
}
async function toggle(account) {
  try { await settingsService.setBankAccountActive(account.id, !account.is_active); await load(); }
  catch (cause) { error.value = getApiErrorMessage(cause, 'تغییر وضعیت حساب انجام نشد'); }
}
onMounted(() => { load().catch((cause) => { error.value = getApiErrorMessage(cause, 'دریافت حساب‌ها انجام نشد'); }); });
</script>
