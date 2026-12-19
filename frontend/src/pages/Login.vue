<template>
  <div class="min-h-screen bg-[#f4f1e7] flex items-center justify-center p-4">
    <div class="bg-[#fffdf8] border border-stone-200 rounded-lg shadow-xl p-8 w-full max-w-md">
      <!-- Logo / Title -->
      <div class="text-center mb-8">
        <div class="inline-flex items-center justify-center w-16 h-16 bg-emerald-100 text-emerald-900 rounded-full mb-4">
          <svg fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-10">
            <path stroke-linecap="round" stroke-linejoin="round"
              d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15M12 9l-3 3m0 0 3 3m-3-3h12.75" />
          </svg>
        </div>
        <h1 class="text-2xl font-bold text-gray-800">مدیریت حساب‌ها</h1>
      </div>

      <!-- Login Form -->
      <form @submit.prevent="handleLogin" class="space-y-5">
        <!-- Username -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">نام کاربری</label>
          <input v-model="form.username" type="text" placeholder="نام کاربری را وارد کنید"
            class="w-full px-4 py-3 border border-stone-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-emerald-100 focus:border-emerald-700 transition"
            :class="{ 'border-red-500': errors.username }" autocomplete="username" />
          <p v-if="errors.username" class="text-red-500 text-xs mt-1">{{ errors.username }}</p>
        </div>

        <!-- Password -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">رمز عبور</label>
          <input v-model="form.password" type="password" placeholder="رمز عبور را وارد کنید"
            class="w-full px-4 py-3 border border-stone-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-emerald-100 focus:border-emerald-700 transition"
            :class="{ 'border-red-500': errors.password }" autocomplete="current-password" />
          <p v-if="errors.password" class="text-red-500 text-xs mt-1">{{ errors.password }}</p>
        </div>

        <!-- Error message -->
        <div v-if="loginError" class="bg-red-50 border border-red-200 rounded-lg p-3">
          <p class="text-red-600 text-sm text-center">{{ loginError }}</p>
        </div>

        <!-- Submit button -->
        <button type="submit" :disabled="loading"
          class="w-full bg-teal-700 text-white py-3 rounded-lg font-semibold hover:bg-teal-800 focus:outline-none focus:ring-4 focus:ring-emerald-100 focus:ring-offset-2 transition disabled:opacity-50 disabled:cursor-not-allowed">
          <span v-if="loading" class="flex items-center justify-center gap-2">
            <svg class="animate-spin h-5 w-5" fill="none" viewBox="0 0 24 24">
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
              <path class="opacity-75" fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z">
              </path>
            </svg>
            در حال ورود...
          </span>
          <span v-else>ورود به سیستم</span>
        </button>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useToast } from 'vue-toastification';
import { useAuthStore } from '../stores/authStore';
import { useFormState } from '../composables/useFormState';

const router = useRouter();
const toast = useToast();
const authStore = useAuthStore();

const {
  form,
  errors,
  saving: loading,
  submit
} = useFormState({
  username: '',
  password: ''
}, {
  validate: (values) => ({
    username: String(values.username || '').trim() ? '' : 'نام کاربری الزامی است',
    password: values.password ? '' : 'رمز عبور الزامی است'
  })
});

const loginError = ref('');

async function handleLogin() {
  loginError.value = '';

  const result = await submit(async (values) => {
    const loginResult = await authStore.login(values.username, values.password);

    if (loginResult.success) {
      toast.success('با موفقیت وارد شدید');
      await router.push('/home');
    } else {
      toast.error('نام کاربری یا رمز عبور اشتباه است');
      loginError.value = loginResult.message || 'نام کاربری یا رمز عبور اشتباه است';
      form.password = '';
    }

    return loginResult;
  });

  if (result.validation) {
    if (result.errors.username) toast.error('نام کاربری را وارد کنید');
    if (result.errors.password) toast.error('رمز عبور را وارد کنید');
  }
}
</script>
