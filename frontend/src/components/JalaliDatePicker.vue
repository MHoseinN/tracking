<template>
  <div ref="pickerRoot" class="jalali-picker"
    :class="triggerMode === 'input' ? 'jalali-picker--input' : 'jalali-picker--button'">
    <div v-if="triggerMode === 'input'" class="jalali-picker__field" :class="{ 'is-open': show, 'is-error': error }">
      <svg class="jalali-picker__field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="2" stroke-width="1.8" />
        <path d="M7 3v4m10-4v4M3 10h18" stroke-linecap="round" stroke-width="1.8" />
      </svg>
      <input :value="displayValue" type="text" readonly :placeholder="placeholder" :aria-expanded="show"
        aria-haspopup="dialog" @focus="openCalendar" @click="openCalendar" @keydown.enter.prevent="openCalendar"
        @keydown.space.prevent="openCalendar" @keydown.esc="closeCalendar" class="jalali-picker__input"
        :class="inputClass" />
      <svg class="jalali-picker__field-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        aria-hidden="true">
        <path d="m7 10 5 5 5-5" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" />
      </svg>
    </div>
    <button v-else type="button" class="jalali-picker__button"
      :class="[buttonClass, { 'is-open': show, 'is-error': error }]" :aria-expanded="show" aria-haspopup="dialog"
      @click="toggleCalendar" @keydown.esc="closeCalendar">
      <svg class="jalali-picker__button-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="2" stroke-width="1.8" />
        <path d="M7 3v4m10-4v4M3 10h18" stroke-linecap="round" stroke-width="1.8" />
      </svg>
      <span>{{ displayValue || buttonPlaceholder }}</span>
      <svg class="jalali-picker__button-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        aria-hidden="true">
        <path d="m7 10 5 5 5-5" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" />
      </svg>
    </button>

    <Teleport to="body">
      <div v-if="show" ref="calendarPanel" class="jalali-picker__panel" :style="calendarStyle" role="dialog"
        aria-label="انتخاب تاریخ شمسی" dir="rtl" @keydown.esc="closeCalendar">
        <div class="jalali-picker__month-bar">
          <button type="button" class="jalali-picker__nav" aria-label="ماه قبل" @click="prevMonth">‹</button>
          <div class="jalali-picker__month-label">{{ monthLabel }} <span>{{ formatYear(currentYear) }}</span></div>
          <button type="button" class="jalali-picker__nav" aria-label="ماه بعد" @click="nextMonth">›</button>
        </div>
        <div class="jalali-picker__weekdays">
          <span v-for="dayName in weekDays" :key="dayName">{{ dayName }}</span>
        </div>
        <div class="jalali-picker__days">
          <span v-for="blank in blanks" :key="`b-${blank}`" aria-hidden="true"></span>
          <button v-for="day in daysInMonth" :key="day" type="button"
            :class="{ 'is-selected': isSelectedDay(day), 'is-today': isToday(day) }"
            :aria-label="`${day} ${monthLabel} ${currentYear}`" :aria-pressed="isSelectedDay(day)"
            @click="selectDay(day)">{{ formatDay(day) }}</button>
        </div>
        <div class="jalali-picker__footer">
          <button type="button" class="jalali-picker__quick" @click="selectToday">امروز</button>
          <button v-if="showTomorrowShortcut" type="button" class="jalali-picker__quick"
            @click="selectTomorrow">فردا</button>
          <button type="button" class="jalali-picker__clear" @click="clearDate">پاک‌کردن تاریخ</button>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import PersianDate from 'persian-date';
import { formatYear, PERSIAN_MONTHS } from '../utils/dateConverter';

const props = defineProps({
  modelValue: { type: String, default: '' },
  error: { type: Boolean, default: false },
  triggerMode: { type: String, default: 'input' },
  placeholder: { type: String, default: 'تاریخ(شمسی)' },
  buttonPlaceholder: { type: String, default: 'انتخاب تاریخ' },
  inputClass: { type: String, default: '' },
  buttonClass: { type: String, default: '' },
  showTomorrowShortcut: { type: Boolean, default: false }
});
const emit = defineEmits(['update:modelValue']);

const show = ref(false);
const currentYear = ref(null);
const currentMonth = ref(null);
const selectedDay = ref(null);
const displayValue = ref('');
const pickerRoot = ref(null);
const calendarPanel = ref(null);
const calendarStyle = ref({ top: '0px', left: '0px', zIndex: 220, maxHeight: 'calc(100vh - 16px)' });

const weekDays = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
const persianNumber = new Intl.NumberFormat('fa-IR', { useGrouping: false });
const today = computed(() => {
  const date = new PersianDate();
  return { y: date.year(), m: date.month(), d: date.date() };
});

function formatDay(day) {
  return persianNumber.format(day);
}

function isSelectedDay(day) {
  const selected = parseModel(props.modelValue);
  return selected?.y === currentYear.value && selected?.m === currentMonth.value && selected?.d === day;
}

function isToday(day) {
  return today.value.y === currentYear.value && today.value.m === currentMonth.value && today.value.d === day;
}

function parseModel(val) {
  if (!val) return null;
  const m = String(val).match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

function formatPersian(y, m, d) {
  return `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
}

watch(() => props.modelValue, (v) => {
  const p = parseModel(v);
  if (p) {
    currentYear.value = p.y;
    currentMonth.value = p.m;
    selectedDay.value = p.d;
    displayValue.value = formatPersian(p.y, p.m, p.d);
  } else {
    // if empty, set current to today
    const pd = new PersianDate();
    currentYear.value = pd.year();
    currentMonth.value = pd.month();
    selectedDay.value = null;
    displayValue.value = '';
  }
});

onMounted(() => {
  const p = parseModel(props.modelValue);
  if (p) {
    currentYear.value = p.y;
    currentMonth.value = p.m;
    selectedDay.value = p.d;
    displayValue.value = formatPersian(p.y, p.m, p.d);
  } else {
    const pd = new PersianDate();
    currentYear.value = pd.year();
    currentMonth.value = pd.month();
  }

  document.addEventListener('mousedown', handleClickOutside);
});

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', handleClickOutside);
  removePositionListeners();
});

watch(show, async (open) => {
  if (!open) return removePositionListeners();
  addPositionListeners();
  await nextTick();
  updateCalendarPosition();
});

const monthLabel = computed(() => PERSIAN_MONTHS[currentMonth.value - 1] || '');

const daysInMonth = computed(() => {
  try {
    const nextMonth = currentMonth.value === 12 ? 1 : currentMonth.value + 1;
    const nextYear = currentMonth.value === 12 ? currentYear.value + 1 : currentYear.value;
    const endPd = new PersianDate([nextYear, nextMonth, 1]).subtract('day', 1);
    const len = endPd.date();
    return Array.from({ length: len }, (_, i) => i + 1);
  } catch (e) {
    return [];
  }
});

const blanks = computed(() => {
  try {
    const startPd = new PersianDate([currentYear.value, currentMonth.value, 1]);
    const startGreg = startPd.toCalendar('gregorian').toLocale('en').format('YYYY-MM-DD');
    const d = new Date(startGreg);
    // Get weekday index: convert JS Sunday(0)-Saturday(6) to Persian week starting Saturday
    // We'll map: JS 6(Sat) -> 0, 0(Sun)->1, 1->2, ..., 5->6
    const jsWeekday = d.getDay();
    const persianWeekIndex = (jsWeekday + 1) % 7; // Saturday -> 0
    return Array.from({ length: persianWeekIndex }, (_, i) => i);
  } catch (e) {
    return [];
  }
});

function openCalendar() {
  if (!show.value) {
    const selected = parseModel(props.modelValue) || today.value;
    currentYear.value = selected.y;
    currentMonth.value = selected.m;
  }
  show.value = true;
}
function toggleCalendar() {
  if (show.value) closeCalendar();
  else openCalendar();
}
function closeCalendar() {
  show.value = false;
}
function selectToday() {
  currentYear.value = today.value.y;
  currentMonth.value = today.value.m;
  selectDay(today.value.d);
}
function selectTomorrow() {
  const tomorrow = new PersianDate().add('day', 1);
  currentYear.value = tomorrow.year();
  currentMonth.value = tomorrow.month();
  selectDay(tomorrow.date());
}
function clearDate() {
  selectedDay.value = null;
  displayValue.value = '';
  emit('update:modelValue', '');
  closeCalendar();
}

function handleClickOutside(event) {
  if (!show.value) return;
  if (!pickerRoot.value) return;

  if (!pickerRoot.value.contains(event.target) && !calendarPanel.value?.contains(event.target)) {
    closeCalendar();
  }
}

function addPositionListeners() {
  window.addEventListener('resize', updateCalendarPosition);
  window.addEventListener('scroll', updateCalendarPosition, true);
}

function removePositionListeners() {
  window.removeEventListener('resize', updateCalendarPosition);
  window.removeEventListener('scroll', updateCalendarPosition, true);
}

function updateCalendarPosition() {
  if (!show.value || !pickerRoot.value) return;
  const triggerRect = pickerRoot.value.getBoundingClientRect();
  const panelWidth = calendarPanel.value?.offsetWidth || 272;
  const panelHeight = calendarPanel.value?.offsetHeight || 300;
  const viewportPadding = 8;
  const gap = 6;
  const spaceBelow = window.innerHeight - triggerRect.bottom - viewportPadding;
  const spaceAbove = triggerRect.top - viewportPadding;
  let top = triggerRect.bottom + gap;
  if (spaceBelow < panelHeight + gap && spaceAbove > spaceBelow) top = triggerRect.top - panelHeight - gap;
  top = Math.max(viewportPadding, Math.min(top, window.innerHeight - panelHeight - viewportPadding));
  let left = triggerRect.right - panelWidth;
  left = Math.max(viewportPadding, Math.min(left, window.innerWidth - panelWidth - viewportPadding));
  calendarStyle.value = {
    top: `${Math.round(top)}px`, left: `${Math.round(left)}px`, zIndex: 220,
    maxHeight: `calc(100vh - ${viewportPadding * 2}px)`
  };
}

function prevMonth() {
  if (currentMonth.value === 1) {
    currentYear.value -= 1;
    currentMonth.value = 12;
  } else {
    currentMonth.value -= 1;
  }
}
function nextMonth() {
  if (currentMonth.value === 12) {
    currentYear.value += 1;
    currentMonth.value = 1;
  } else {
    currentMonth.value += 1;
  }
}

function selectDay(day) {
  selectedDay.value = day;
  const val = formatPersian(currentYear.value, currentMonth.value, day);
  displayValue.value = val;
  emit('update:modelValue', val);
  // Close after selection
  show.value = false;
}
</script>

<style scoped>
.jalali-picker {
  position: relative;
}

.jalali-picker--input {
  width: 100%;
  height: 100%;
  min-height: inherit;
}

.jalali-picker--button {
  display: inline-flex;
}

.jalali-picker__field {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: inherit;
}

.jalali-picker__input {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 2.4rem;
  border: 1px solid #d6d3d1;
  border-radius: .3rem;
  background: #fff;
  padding: 0 2rem;
  color: #1f2937;
  direction: ltr;
  text-align: center;
  font-size: .9rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: border-color .18s ease, box-shadow .18s ease, background .18s ease;
}

.jalali-picker__input::placeholder {
  color: #94a3b8;
  font-weight: 500;
}

.jalali-picker__input:hover {
  border-color: #8d99b3;
  background: #fffdfa;
}

.jalali-picker__input:focus {
  border-color: #435588;
  outline: 2px solid #c9d1ea;
  outline-offset: 1px;
  box-shadow: none;
}

.jalali-picker__field.is-error .jalali-picker__input {
  border-color: #f43f5e;
}

.jalali-picker__field-icon,
.jalali-picker__field-chevron {
  position: absolute;
  top: 50%;
  z-index: 1;
  pointer-events: none;
  transform: translateY(-50%);
}

.jalali-picker__field-icon {
  right: .6rem;
  width: 1rem;
  height: 1rem;
  color: #435588;
}

.jalali-picker__field-chevron {
  left: .6rem;
  width: .9rem;
  height: .9rem;
  color: #64748b;
}

.jalali-picker__button {
  display: inline-flex;
  min-height: 2.4rem;
  align-items: center;
  gap: .55rem;
  border: 1px solid #d6d3d1;
  border-radius: .3rem;
  background: #fff;
  padding: 0 .85rem;
  color: #1f2937;
  font-size: .875rem;
  font-weight: 700;
  transition: border-color .18s ease, box-shadow .18s ease, background .18s ease;
}

.jalali-picker__button:hover {
  border-color: #8d99b3;
  background: #fffdfa;
}

.jalali-picker__button:focus-visible,
.jalali-picker__button.is-open {
  border-color: #435588;
  outline: 2px solid #c9d1ea;
  outline-offset: 1px;
  box-shadow: none;
}

.jalali-picker__button.is-error {
  border-color: #f43f5e;
}

.jalali-picker__button-icon {
  width: 1.1rem;
  height: 1.1rem;
  color: #435588;
}

.jalali-picker__button-chevron {
  width: .85rem;
  height: .85rem;
  color: #64748b;
}

.jalali-picker__panel {
  position: fixed;
  width: min(17rem, calc(100vw - 1rem));
  overflow-y: auto;
  border: 1px solid #d9d3c7;
  border-radius: .4rem;
  background: #fffdfa;
  box-shadow: 0 18px 42px #20284230;
}

.jalali-picker__month-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .5rem;
  padding: .45rem .6rem;
  border-bottom: 1px solid #e6e5e0;
  background: #f0f1f4;
}

.jalali-picker__month-label {
  color: #252b3e;
  font-size: .85rem;
  font-weight: 900;
}

.jalali-picker__month-label span {
  margin-right: .25rem;
  color: #667b72;
  font-weight: 700;
}

.jalali-picker__nav {
  display: grid;
  width: 1.85rem;
  height: 1.85rem;
  place-items: center;
  border: 1px solid #e5e0d6;
  border-radius: .25rem;
  background: white;
  color: #435588;
  font-size: 1.25rem;
  line-height: 1;
}

.jalali-picker__nav:hover {
  border-color: #8eb7a8;
  background: #edf6f0;
}

.jalali-picker__weekdays,
.jalali-picker__days {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: .1rem;
  padding: 0 .45rem;
  text-align: center;
}

.jalali-picker__weekdays {
  margin: .25rem 0 .1rem;
  padding-top: .15rem;
  border-top: 0;
  color: #789087;
  font-size: .7rem;
  font-weight: 900;
}

.jalali-picker__weekdays span {
  height: 1.2rem;
}

.jalali-picker__days {
  padding-bottom: .4rem;
}

.jalali-picker__days button {
  display: grid;
  height: 1.9rem;
  place-items: center;
  border: 1px solid transparent;
  border-radius: .25rem;
  color: #334155;
  font-size: .82rem;
  font-weight: 700;
}

.jalali-picker__days button:hover {
  background: #e8ebf3;
  color: #30416e;
}

.jalali-picker__days button.is-today {
  border-color: #a56d4c;
  color: #875438;
}

.jalali-picker__days button.is-selected {
  border-color: #435588;
  background: #435588;
  color: white;
  box-shadow: none;
}

.jalali-picker__footer {
  display: flex;
  gap: .3rem;
  padding: .4rem .5rem;
  border-top: 1px solid #e8e1d5;
  background: #f7f6f2;
}

.jalali-picker__footer button {
  min-height: 1.9rem;
  border-radius: .25rem;
  font-size: .68rem;
  font-weight: 900;
}

.jalali-picker__quick {
  flex: 1;
  background: #435588;
  color: white;
}

.jalali-picker__quick:hover {
  background: #30416e;
}

.jalali-picker__clear {
  flex: 1.3;
  border: 1px solid #d8d1c3;
  background: white;
  color: #566178;
}

.jalali-picker__clear:hover {
  border-color: #8eb7a8;
  background: #edf6f0;
  color: #0f6b53;
}
</style>
