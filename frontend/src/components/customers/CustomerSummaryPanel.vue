<template>
  <section class="mb-2 space-y-3">
    <section class="customer-summary__profile">
      <button type="button" class="customer-summary__preview" :aria-expanded="open" @click="$emit('toggle')">
        <span class="customer-summary__avatar" aria-hidden="true">
          <svg fill="none" viewBox="0 0 24 24" stroke-width="1.7" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round"
              d="M17.982 18.725A7.488 7.488 0 0 0 12 15.75a7.488 7.488 0 0 0-5.982 2.975m11.963 0a9 9 0 1 0-11.963 0m11.963 0A8.966 8.966 0 0 1 12 21a8.966 8.966 0 0 1-5.982-2.275M15 9.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
          </svg>
        </span>

        <span class="customer-summary__identity">
          <strong>{{ customer?.name || `${draft.first_name || ''} ${draft.last_name || ''}`.trim() || 'مشتری' }}</strong>
        </span>

        <span class="customer-summary__facts">
          <span class="customer-summary__fact"><small>وضعیت مشتری</small><strong>{{ draft.account_status || 'تعیین نشده' }}</strong></span>
          <span class="customer-summary__fact"><small>وضعیت مالی</small><strong>{{ financialStatus }}</strong></span>
          <span class="customer-summary__fact"><small>شماره تماس</small><strong dir="ltr">{{ draft.phone || customer?.phone || '—' }}</strong></span>
          <span class="customer-summary__fact"><small>معرف</small><strong>{{ draft.referrer || customer?.referrer || '—' }}</strong></span>
        </span>

        <span class="customer-summary__toggle">
          <span>{{ open ? 'بستن جزئیات' : 'نمایش جزئیات' }}</span>
          <svg :class="open ? 'rotate-180' : ''" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
          </svg>
        </span>
      </button>

      <CustomerProfileEditor v-if="open" class="customer-summary__editor" :draft="draft" :notes="notes"
        :account-status-select-options="accountStatusSelectOptions" :phone-duplicate-error="phoneDuplicateError"
        :changed="changed" :saving="saving" @update-field="handleUpdateField"
        @update:notes="$emit('update:notes', $event)" @save="$emit('save')" />
    </section>

    <div v-if="showStats" class="customer-finance-cards" aria-label="خلاصه مالی مشتری">
      <article class="customer-finance-card customer-finance-card--total"><span>کل درآمد حاصل از مشتری</span><div class="customer-finance-card__total"><strong>{{ payableAmount }}</strong><small>{{ listCount }} لیست ثبت‌شده</small></div></article>
      <article class="customer-finance-card customer-finance-card--paid">
        <div class="customer-finance-card__details"><span>تسویه‌شده</span><strong>{{ settledAmount }}</strong></div>
        <div class="customer-finance-card__ring customer-finance-card__ring--paid" :style="{ '--progress': `${settledPercent}%` }" role="img" :aria-label="`تسویه‌شده: ${settledPercent} درصد از کل`"><b>{{ settledPercent.toLocaleString('fa-IR') }}٪</b></div>
      </article>
      <article class="customer-finance-card customer-finance-card--debt">
        <div class="customer-finance-card__details"><span>بدهی</span><strong>{{ remainingAmount }}</strong></div>
        <div class="customer-finance-card__ring customer-finance-card__ring--debt" :style="{ '--progress': `${remainingPercent}%` }" role="img" :aria-label="`بدهی: ${remainingPercent} درصد از کل`"><b>{{ remainingPercent.toLocaleString('fa-IR') }}٪</b></div>
      </article>
    </div>
  </section>
</template>

<script setup>
import CustomerProfileEditor from './CustomerProfileEditor.vue';

const props = defineProps({
  customer: { type: Object, default: null },
  showStats: { type: Boolean, default: false },
  financialStatus: { type: String, default: 'بدون بدهی' },
  settledAmount: { type: String, required: true },
  remainingAmount: { type: String, required: true },
  payableAmount: { type: String, required: true },
  invoiceCount: { type: String, required: true },
  listCount: { type: String, required: true },
  settledPercent: { type: Number, default: 0 },
  remainingPercent: { type: Number, default: 0 },
  open: { type: Boolean, default: false },
  draft: { type: Object, required: true },
  notes: { type: String, default: '' },
  accountStatusSelectOptions: { type: Array, default: () => [] },
  phoneDuplicateError: { type: String, default: '' },
  changed: { type: Boolean, default: false },
  saving: { type: Boolean, default: false }
});

const emit = defineEmits(['toggle', 'update-field', 'update:notes', 'save']);

function handleUpdateField(field, value) {
  emit('update-field', field, value);
}
</script>

<style scoped>
.customer-finance-cards { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:1rem; }
.customer-finance-card { display:flex; min-height:9rem; flex-direction:column; justify-content:space-between; padding:1.25rem 1.4rem; border:1px solid #dfe8df; border-radius:1rem; background:linear-gradient(130deg,#fff,#f8fbf8); box-shadow:0 6px 20px #163b2308; }
.customer-finance-card span { color:#52695e; font-size:.8rem; font-weight:850; }
.customer-finance-card strong { color:#153c30; font-size:clamp(1.05rem,2vw,1.5rem); font-weight:950; }
.customer-finance-card__total { display:flex; flex-wrap:wrap; align-items:end; justify-content:space-between; gap:.4rem 1rem; }
.customer-finance-card__total small { border-radius:2rem; padding:.3rem .7rem; background:#e9f2ec; color:#2f6651; font-size:.72rem; font-weight:800; white-space:nowrap; }
.customer-finance-card--paid { border-color:#c8e8d8; background:linear-gradient(130deg,#effbf4,#fff); }
.customer-finance-card--debt { border-color:#f5d9db; background:linear-gradient(130deg,#fff2f3,#fff); }
.customer-finance-card--debt strong { color:#c22646; }
.customer-finance-card--paid,.customer-finance-card--debt { flex-direction:row; align-items:center; gap:1rem; }
.customer-finance-card__details { display:flex; min-width:0; height:100%; flex-direction:column; justify-content:space-between; gap:.75rem; }
.customer-finance-card__ring { display:grid; width:5.7rem; height:5.7rem; flex:none; place-items:center; border-radius:50%; background:conic-gradient(var(--ring-color) var(--progress),var(--ring-track) 0); }
.customer-finance-card__ring::before { content:''; grid-area:1/1; width:4.15rem; height:4.15rem; border-radius:50%; background:#fff; }
.customer-finance-card__ring b { z-index:1; grid-area:1/1; font-size:1.05rem; color:var(--ring-color); }
.customer-finance-card__ring--paid { --ring-color:#119a73; --ring-track:#d5eee3; }
.customer-finance-card__ring--debt { --ring-color:#df4660; --ring-track:#f8dce2; }
@media(max-width:700px) { .customer-finance-cards { grid-template-columns:1fr; } .customer-finance-card { min-height:6.5rem; } }
.customer-summary__profile { overflow:hidden; border:1px solid #dde5e1; border-radius:.85rem; background:#fff; box-shadow:0 4px 14px rgb(15 23 42 / .05); }
.customer-summary__preview { display:grid; width:100%; min-height:5.5rem; grid-template-columns:auto minmax(9rem,1fr) minmax(28rem,3fr) auto; align-items:center; gap:1rem; padding:.85rem 1rem; text-align:right; transition:background .18s ease; }
.customer-summary__preview:hover { background:#fbfdfc; }
.customer-summary__avatar { display:grid; width:3.25rem; height:3.25rem; place-items:center; border-radius:.75rem; background:#e5f6ef; color:#08745d; }
.customer-summary__avatar svg { width:2rem; height:2rem; }
.customer-summary__identity { min-width:0; }
.customer-summary__identity strong { display:block; overflow:hidden; color:#172033; font-size:1.05rem; font-weight:950; text-overflow:ellipsis; white-space:nowrap; }
.customer-summary__identity small { display:block; margin-top:.25rem; color:#94a3b8; font-size:.67rem; }
.customer-summary__facts { display:grid; min-width:0; grid-template-columns:repeat(4,minmax(0,1fr)); border-right:1px solid #e7ece9; }
.customer-summary__fact { min-width:0; padding:.2rem 1rem; border-left:1px solid #e7ece9; }
.customer-summary__fact small { display:block; color:#8b97a7; font-size:.65rem; font-weight:750; }
.customer-summary__fact strong { display:block; overflow:hidden; margin-top:.28rem; color:#344054; font-size:.82rem; font-weight:900; text-overflow:ellipsis; white-space:nowrap; }
.customer-summary__toggle { display:flex; height:2.65rem; align-items:center; gap:.5rem; border:1px solid #cfe0d9; border-radius:.65rem; padding:0 .8rem; color:#0b735d; font-size:.7rem; font-weight:900; white-space:nowrap; }
.customer-summary__toggle svg { width:1rem; height:1rem; transition:transform .18s ease; }
.customer-summary__editor { border-top:1px solid #e2e8e5; background:#fff; }
@media(max-width:1100px){.customer-summary__preview{grid-template-columns:auto minmax(9rem,1fr) auto}.customer-summary__facts{grid-column:1/-1; grid-row:2; border-top:1px solid #edf1ef; border-right:0; padding-top:.7rem}.customer-summary__toggle{grid-column:3;grid-row:1}}
@media(max-width:640px){.customer-summary__preview{grid-template-columns:auto minmax(0,1fr) auto;gap:.7rem}.customer-summary__toggle span{display:none}.customer-summary__toggle{width:2.65rem;justify-content:center;padding:0}.customer-summary__facts{grid-template-columns:repeat(2,minmax(0,1fr));gap:.55rem}.customer-summary__fact{border:0;border-radius:.55rem;background:#f7f9f8;padding:.55rem .7rem}}
</style>
