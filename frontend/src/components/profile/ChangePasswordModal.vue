<template>
  <AppModal :is-open="isOpen" title="تغییر رمز عبور"
    description="برای امنیت حساب، ابتدا رمز فعلی را وارد کنید." :busy="saving" @close="close">
    <form id="change-password-form" class="space-y-5" @submit.prevent="submit">
      <AppFormField for-id="current-password" label="رمز عبور فعلی" required>
        <template #default="{ controlId }">
          <div class="relative">
            <input :id="controlId" v-model="form.current" :type="visible.current ? 'text' : 'password'"
              autocomplete="current-password" maxlength="128" dir="ltr" class="app-input h-12 px-12 text-left" />
            <button type="button" class="password-visibility" :aria-label="visible.current ? 'پنهان کردن رمز فعلی' : 'نمایش رمز فعلی'"
              :aria-pressed="visible.current" @click="visible.current = !visible.current">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="h-5 w-5" aria-hidden="true">
                <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" /><circle cx="12" cy="12" r="3" />
                <path v-if="!visible.current" d="m4 20 16-16" stroke-linecap="round" />
              </svg>
            </button>
          </div>
        </template>
      </AppFormField>
      <AppFormField for-id="new-password" label="رمز عبور جدید" :error="passwordError" required>
        <template #default="{ controlId, describedBy }">
          <div class="relative">
            <input :id="controlId" v-model="form.next" :type="visible.next ? 'text' : 'password'"
              autocomplete="new-password" maxlength="128" dir="ltr" class="app-input h-12 px-12 text-left"
              :aria-describedby="describedBy" />
            <button type="button" class="password-visibility" :aria-label="visible.next ? 'پنهان کردن رمز جدید' : 'نمایش رمز جدید'"
              :aria-pressed="visible.next" @click="visible.next = !visible.next">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="h-5 w-5" aria-hidden="true">
                <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" /><circle cx="12" cy="12" r="3" />
                <path v-if="!visible.next" d="m4 20 16-16" stroke-linecap="round" />
              </svg>
            </button>
          </div>
        </template>
      </AppFormField>
      <AppFormField for-id="confirm-password" label="تکرار رمز عبور جدید" required>
        <template #default="{ controlId }">
          <div class="relative">
            <input :id="controlId" v-model="form.confirm" :type="visible.confirm ? 'text' : 'password'"
              autocomplete="new-password" maxlength="128" dir="ltr" class="app-input h-12 px-12 text-left" />
            <button type="button" class="password-visibility" :aria-label="visible.confirm ? 'پنهان کردن تکرار رمز' : 'نمایش تکرار رمز'"
              :aria-pressed="visible.confirm" @click="visible.confirm = !visible.confirm">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="h-5 w-5" aria-hidden="true">
                <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" /><circle cx="12" cy="12" r="3" />
                <path v-if="!visible.confirm" d="m4 20 16-16" stroke-linecap="round" />
              </svg>
            </button>
          </div>
        </template>
      </AppFormField>
    </form>
    <template #footer>
      <AppButton type="submit" form="change-password-form" variant="primary" size="lg" class="w-full sm:w-auto" :loading="saving">ثبت رمز جدید</AppButton>
      <AppButton variant="secondary" size="lg" class="w-full sm:w-auto" :disabled="saving" @click="close">انصراف</AppButton>
    </template>
  </AppModal>
</template>

<script setup>
import { computed, reactive, watch } from 'vue';
import AppButton from '../ui/AppButton.vue';
import AppFormField from '../ui/AppFormField.vue';
import AppModal from '../ui/AppModal.vue';

const props = defineProps({ isOpen: { type: Boolean, default: false }, saving: { type: Boolean, default: false } });
const emit = defineEmits(['close', 'submit']);
const form = reactive({ current: '', next: '', confirm: '' });
const visible = reactive({ current: false, next: false, confirm: false });
const passwordError = computed(() => {
  if (form.next && form.next.length < 6) return 'رمز جدید باید حداقل ۶ کاراکتر باشد.';
  if (form.confirm && form.next !== form.confirm) return 'تکرار رمز عبور با رمز جدید یکسان نیست.';
  return '';
});
function close() { if (!props.saving) emit('close'); }
function submit() {
  if (!form.current || !form.next || !form.confirm || passwordError.value) return;
  emit('submit', { current_password: form.current, new_password: form.next });
}
watch(() => props.isOpen, (open) => {
  if (open) {
    Object.assign(form, { current: '', next: '', confirm: '' });
    Object.assign(visible, { current: false, next: false, confirm: false });
  }
});
</script>

<style scoped>
.password-visibility {
  position: absolute;
  top: .25rem;
  inset-inline-end: .25rem;
  display: grid;
  width: 2.5rem;
  height: 2.5rem;
  place-items: center;
  border-radius: .5rem;
  color: #64748b;
}
.password-visibility:hover { background: #f1f5f9; color: #0f766e; }
.password-visibility:focus-visible { outline: 2px solid #0f766e; outline-offset: 2px; }
</style>
