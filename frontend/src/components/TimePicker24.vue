<template>
  <div ref="pickerRoot" class="time-picker-24">
    <button type="button" class="time-picker-24__trigger" :class="inputClass"
      :aria-expanded="show ? 'true' : 'false'" aria-haspopup="dialog" @click="togglePicker">
      <svg class="time-picker-24__icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke-width="1.8" />
        <path d="M12 7v5l3 2" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" />
      </svg>
      <span v-if="normalizedValue" class="time-picker-24__value">
        <b>{{ selectedHour }}</b><i>:</i><b>{{ selectedMinute }}</b>
      </span>
      <span v-else class="time-picker-24__placeholder">{{ placeholder }}</span>
      <svg class="time-picker-24__chevron" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path d="m7 10 5 5 5-5" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" />
      </svg>
    </button>

    <Teleport to="body">
      <div v-if="show" ref="pickerPanel" class="time-picker-24__panel" :style="panelStyle"
        dir="rtl" role="dialog" aria-label="انتخاب ساعت" @keydown.esc="closePicker">
        <div class="time-picker-24__columns" dir="ltr">
          <section>
            <span>ساعت</span>
            <div ref="hoursList" class="time-picker-24__list">
              <button v-for="hour in hours" :key="hour" type="button"
                :class="{ 'is-selected': hour === selectedHour }" @click="selectedHour = hour">
                {{ hour }}
              </button>
            </div>
          </section>
          <div class="time-picker-24__separator">:</div>
          <section>
            <span>دقیقه</span>
            <div ref="minutesList" class="time-picker-24__list">
              <button v-for="minute in minutes" :key="minute" type="button"
                :class="{ 'is-selected': minute === selectedMinute }" @click="selectedMinute = minute">
                {{ minute }}
              </button>
            </div>
          </section>
        </div>

        <div class="time-picker-24__quick-actions">
          <button type="button" @click="selectNow">اکنون</button>
          <button v-for="time in quickTimes" :key="time" type="button" @click="selectTime(time)">{{ time }}</button>
        </div>
        <div class="time-picker-24__footer">
          <button type="button" class="time-picker-24__confirm" @click="confirmSelection">تأیید ساعت</button>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps({
  modelValue: { type: String, default: '' },
  inputClass: { type: String, default: '' },
  placeholder: { type: String, default: 'انتخاب ساعت' }
});
const emit = defineEmits(['update:modelValue']);

const pickerRoot = ref(null);
const pickerPanel = ref(null);
const hoursList = ref(null);
const minutesList = ref(null);
const show = ref(false);
const selectedHour = ref('00');
const selectedMinute = ref('00');
const panelStyle = ref({ top: '0px', left: '0px', zIndex: 230 });
const hours = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'));
const minutes = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0'));
const quickTimes = ['13:00', '17:00', '21:00'];
const normalizedValue = computed(() => normalizeTime(props.modelValue));

watch(() => props.modelValue, syncFromModel, { immediate: true });
watch(show, async (open) => {
  if (!open) return removePositionListeners();
  syncFromModel(props.modelValue, true);
  addPositionListeners();
  await nextTick();
  updatePanelPosition();
  scrollToSelection();
});

onMounted(() => document.addEventListener('mousedown', handleOutsideClick));
onBeforeUnmount(() => {
  document.removeEventListener('mousedown', handleOutsideClick);
  removePositionListeners();
});

function normalizeTime(value) {
  const match = String(value || '').match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return match ? `${match[1]}:${match[2]}` : '';
}

function syncFromModel(value, useNowWhenEmpty = false) {
  const normalized = normalizeTime(value);
  if (normalized) [selectedHour.value, selectedMinute.value] = normalized.split(':');
  else if (useNowWhenEmpty) {
    const now = new Date();
    selectedHour.value = String(now.getHours()).padStart(2, '0');
    selectedMinute.value = String(now.getMinutes()).padStart(2, '0');
  }
}

function togglePicker() { show.value = !show.value; }
function closePicker() { show.value = false; }
function confirmSelection() {
  emit('update:modelValue', `${selectedHour.value}:${selectedMinute.value}`);
  closePicker();
}
function selectNow() {
  const now = new Date();
  selectedHour.value = String(now.getHours()).padStart(2, '0');
  selectedMinute.value = String(now.getMinutes()).padStart(2, '0');
  nextTick(scrollToSelection);
}
function selectTime(time) {
  [selectedHour.value, selectedMinute.value] = time.split(':');
  nextTick(scrollToSelection);
}
function scrollToSelection() {
  hoursList.value?.querySelector('.is-selected')?.scrollIntoView({ block: 'center' });
  minutesList.value?.querySelector('.is-selected')?.scrollIntoView({ block: 'center' });
}
function handleOutsideClick(event) {
  if (!show.value) return;
  if (!pickerRoot.value?.contains(event.target) && !pickerPanel.value?.contains(event.target)) closePicker();
}
function addPositionListeners() {
  window.addEventListener('resize', updatePanelPosition);
  window.addEventListener('scroll', updatePanelPosition, true);
}
function removePositionListeners() {
  window.removeEventListener('resize', updatePanelPosition);
  window.removeEventListener('scroll', updatePanelPosition, true);
}
function updatePanelPosition() {
  if (!show.value || !pickerRoot.value) return;
  const triggerRect = pickerRoot.value.getBoundingClientRect();
  const panelWidth = pickerPanel.value?.offsetWidth || 240;
  const panelHeight = pickerPanel.value?.offsetHeight || 300;
  const padding = 8;
  const gap = 6;
  const below = window.innerHeight - triggerRect.bottom - padding;
  const above = triggerRect.top - padding;
  let top = below >= panelHeight || below >= above ? triggerRect.bottom + gap : triggerRect.top - panelHeight - gap;
  top = Math.max(padding, Math.min(top, window.innerHeight - panelHeight - padding));
  let left = triggerRect.right - panelWidth;
  left = Math.max(padding, Math.min(left, window.innerWidth - panelWidth - padding));
  panelStyle.value = { top: `${Math.round(top)}px`, left: `${Math.round(left)}px`, zIndex: 230 };
}
</script>

<style scoped>
.time-picker-24 { position: relative; width: 100%; height: 100%; }
.time-picker-24__trigger {
  display: grid; width: 100%; min-height: 2.4rem; grid-template-columns: 1.1rem 1fr .8rem;
  align-items: center; gap: .35rem; border: 1px solid #cbd0d9; border-radius: .3rem;
  background: #fff; padding: 0 .6rem; color: #252b3e; transition: .18s ease;
}
.time-picker-24__trigger:hover { border-color: #8d99b3; background: #fffdfa; }
.time-picker-24__trigger:focus { border-color: #435588; outline: 2px solid #c9d1ea; outline-offset: 1px; }
.time-picker-24__icon { width: 1rem; color: #435588; }
.time-picker-24__chevron { width: .9rem; color: #64748b; }
.time-picker-24__value { direction: ltr; text-align: center; font-variant-numeric: tabular-nums; }
.time-picker-24__value b { font-size: .9rem; font-weight: 900; }
.time-picker-24__value i { margin: 0 .2rem; color: #435588; font-style: normal; font-weight: 900; }
.time-picker-24__placeholder { color: #94a3b8; font-size: .78rem; text-align: center; }
.time-picker-24__panel {
  position: fixed; width: min(15rem, calc(100vw - 1rem)); overflow: hidden;
  border: 1px solid #deddd6; border-radius: .4rem;
  background: #fffdfa; box-shadow: 0 18px 42px #20284230;
}
.time-picker-24__columns { display: grid; grid-template-columns: 1fr .8rem 1fr; gap: .3rem; padding: .55rem .65rem .4rem; }
.time-picker-24__columns section > span { display: block; margin-bottom: .25rem; color: #687185; font-size: .65rem; font-weight: 800; text-align: center; }
.time-picker-24__separator { display: grid; place-items: center; padding-top: 1rem; color: #435588; font-size: 1.1rem; font-weight: 900; }
.time-picker-24__list { height: 8.5rem; overflow-y: auto; padding: .15rem; border: 1px solid #deddd6; border-radius: .25rem; background: #f7f6f2; scrollbar-width: thin; }
.time-picker-24__list button { display: block; width: 100%; height: 1.9rem; border-radius: .25rem; color: #3b4860; font-size: .75rem; font-weight: 800; font-variant-numeric: tabular-nums; }
.time-picker-24__list button:hover { background: #e8ebf3; color: #30416e; }
.time-picker-24__list button.is-selected { background: #435588; color: #fff; box-shadow: none; }
.time-picker-24__quick-actions { display: flex; gap: .3rem; padding: 0 .65rem .45rem; direction: rtl; }
.time-picker-24__quick-actions button { flex: 1; border: 1px solid #d2d7e0; border-radius: .25rem; background: #fff; padding: .3rem .15rem; color: #435588; font-size: .63rem; font-weight: 800; }
.time-picker-24__quick-actions button:hover { border-color: #8d99b3; background: #edf0f7; }
.time-picker-24__footer { display: flex; padding: .45rem .65rem; border-top: 1px solid #deddd6; background: #f7f6f2; }
.time-picker-24__footer button { width: 100%; height: 1.95rem; border-radius: .25rem; font-size: .72rem; font-weight: 900; }
.time-picker-24__confirm { background: #435588; color: #fff; }
.time-picker-24__confirm:hover { background: #30416e; }
</style>
