<template>
  <div class="space-y-5" dir="rtl">
    <AppContentState v-if="loading" loading message="در حال دریافت پروفایل..."
      surface-class="border-0 bg-transparent py-24 shadow-none" />

    <template v-else>

      <section class="profile-identity app-panel" aria-label="خلاصه حساب">
        <span class="profile-identity__avatar" aria-hidden="true">{{ initials }}</span>
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-3">
            <h2 class="truncate text-xl font-black text-slate-900">{{ fullName }}</h2>
            <span class="app-badge border-emerald-200 bg-emerald-50 text-emerald-800">{{ roleLabel }}</span>
          </div>
          <p class="mt-2 text-sm text-slate-500">نام کاربری: <bdi dir="ltr" class="font-semibold text-slate-700">{{ profile.username || '—' }}</bdi></p>
        </div>
      </section>

      <div class="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <section class="app-panel p-5 sm:p-6" aria-labelledby="profile-details-title">
          <div class="flex items-center gap-3">
            <span class="profile-section-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="h-5 w-5">
                <circle cx="12" cy="8" r="3.25" /><path d="M5.5 20a6.5 6.5 0 0 1 13 0" stroke-linecap="round" />
              </svg>
            </span>
            <h2 id="profile-details-title" class="text-lg font-black text-slate-900">اطلاعات شخصی</h2>
          </div>

          <form class="mt-6 grid gap-5 sm:grid-cols-2" @submit.prevent="saveProfile">
            <AppFormField for-id="profile-first-name" label="نام" required>
              <template #default="{ controlId }"><input :id="controlId" v-model.trim="form.first_name" maxlength="50"
                  autocomplete="given-name" class="app-input h-12" /></template>
            </AppFormField>
            <AppFormField for-id="profile-last-name" label="نام خانوادگی" required>
              <template #default="{ controlId }"><input :id="controlId" v-model.trim="form.last_name" maxlength="70"
                  autocomplete="family-name" class="app-input h-12" /></template>
            </AppFormField>
            <AppFormField for-id="profile-username" label="نام کاربری" required>
              <template #default="{ controlId }"><input :id="controlId" v-model.trim="form.username" maxlength="50"
                  autocomplete="username" dir="ltr" class="app-input h-12 text-left" /></template>
            </AppFormField>
            <AppFormField for-id="profile-phone" label="شماره تماس">
              <template #default="{ controlId }"><input :id="controlId" v-model.trim="form.phone" maxlength="50"
                  autocomplete="tel" dir="ltr" class="app-input h-12 text-left" /></template>
            </AppFormField>
            <AppFormField for-id="profile-role" label="نقش">
              <template #default="{ controlId }"><input :id="controlId" :value="roleLabel" readonly
                  aria-readonly="true" class="app-input h-12 cursor-default bg-slate-50 text-slate-500" /></template>
            </AppFormField>
            <div class="flex items-end sm:justify-end">
              <AppButton type="submit" variant="primary" size="lg" :loading="saving" :disabled="!hasChanges" block>
                ذخیره تغییرات
              </AppButton>
            </div>
          </form>
        </section>

        <section class="app-panel flex flex-col p-5 sm:p-6" aria-labelledby="profile-security-title">
          <div class="flex items-center gap-3">
            <span class="profile-section-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="h-5 w-5">
                <rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" stroke-linecap="round" />
              </svg>
            </span>
            <h2 id="profile-security-title" class="text-lg font-black text-slate-900">امنیت حساب</h2>
          </div>
          <p class="mt-5 text-sm leading-7 text-slate-600">برای حفظ امنیت حساب، رمز عبور خود را به‌صورت دوره‌ای تغییر دهید.</p>
          <AppButton variant="secondary" size="lg" class="mt-6 w-full lg:mt-auto" @click="passwordModalOpen = true">
            تغییر رمز عبور
          </AppButton>
        </section>
      </div>

      <section class="app-panel p-4 sm:p-5" aria-label="عملکرد من">
        <UserPerformancePanel title="عملکرد من" profile-layout :fetch-performance="getProfilePerformance" />
      </section>
    </template>
  </div>

  <ChangePasswordModal :is-open="passwordModalOpen" :saving="passwordSaving" @close="passwordModalOpen = false"
    @submit="savePassword" />
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useToast } from 'vue-toastification';
import AppContentState from '../AppContentState.vue';
import AppButton from '../ui/AppButton.vue';
import AppFormField from '../ui/AppFormField.vue';
import AppPageHeader from '../ui/AppPageHeader.vue';
import ChangePasswordModal from './ChangePasswordModal.vue';
import UserPerformancePanel from './UserPerformancePanel.vue';
import { changePassword, getProfile, getProfilePerformance } from '../../modules/auth/api/auth.service';
import { useAuthStore } from '../../stores/authStore';
import { getApiErrorMessage } from '../../utils/apiError';

const authStore = useAuthStore();
const toast = useToast();
const loading = ref(true);
const saving = ref(false);
const passwordSaving = ref(false);
const passwordModalOpen = ref(false);
const profile = ref({});
const form = reactive({ first_name: '', last_name: '', username: '', phone: '' });
const fullName = computed(() => [profile.value.first_name, profile.value.last_name].filter(Boolean).join(' ') || 'کاربر');
const initials = computed(() => [profile.value.first_name, profile.value.last_name].filter(Boolean).map((part) => part.trim()[0]).join('') || 'ک');
const roleLabel = computed(() => profile.value.role === 'MANAGER' ? 'مدیر' : 'ادمین');
const hasChanges = computed(() => ['first_name', 'last_name', 'username', 'phone']
  .some((key) => form[key] !== (profile.value[key] || '')));

function hydrate(data) {
  profile.value = data.user || {};
  form.first_name = profile.value.first_name || '';
  form.last_name = profile.value.last_name || '';
  form.username = profile.value.username || '';
  form.phone = profile.value.phone || '';
}
async function loadProfile() {
  loading.value = true;
  try { hydrate((await getProfile()).data); }
  catch (error) { toast.error(getApiErrorMessage(error, 'دریافت پروفایل با خطا مواجه شد')); }
  finally { loading.value = false; }
}
async function saveProfile() {
  if (!form.first_name || !form.last_name) return toast.error('نام و نام خانوادگی را وارد کنید');
  if (form.username.length < 3) return toast.error('نام کاربری باید حداقل ۳ کاراکتر باشد');
  saving.value = true;
  const result = await authStore.updateProfile({
    first_name: form.first_name,
    last_name: form.last_name,
    username: form.username,
    phone: form.phone || null
  });
  saving.value = false;
  if (!result.success) return toast.error(result.message);
  hydrate(result.data);
  toast.success('مشخصات پروفایل ذخیره شد');
}
async function savePassword(payload) {
  passwordSaving.value = true;
  try {
    await changePassword(payload);
    passwordModalOpen.value = false;
    toast.success('رمز عبور با موفقیت تغییر کرد');
  } catch (error) {
    toast.error(getApiErrorMessage(error, 'تغییر رمز عبور با خطا مواجه شد'));
  } finally { passwordSaving.value = false; }
}
onMounted(loadProfile);
</script>

<style scoped>
.profile-identity {
  display: flex;
  align-items: center;
  gap: 1.25rem;
  padding: 1.5rem;
  background: linear-gradient(110deg, #eff9f3 0%, #fff 58%);
}
.profile-identity__avatar {
  display: grid;
  width: 4.5rem;
  height: 4.5rem;
  flex: 0 0 4.5rem;
  place-items: center;
  border-radius: 1rem;
  background: #0f766e;
  color: #fff;
  font-size: 1.45rem;
  font-weight: 900;
}
.profile-section-icon {
  display: grid;
  width: 2.5rem;
  height: 2.5rem;
  flex: 0 0 2.5rem;
  place-items: center;
  border-radius: .65rem;
  background: #e5f6ef;
  color: #0b876a;
}
@media (max-width: 639px) {
  .profile-identity { padding: 1.25rem; }
  .profile-identity__avatar { width: 3.75rem; height: 3.75rem; flex-basis: 3.75rem; }
}
</style>
