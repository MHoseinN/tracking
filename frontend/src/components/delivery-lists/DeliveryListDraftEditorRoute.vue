<template>
  <div>
    <AppRouteHeader v-if="!embedded">
      <template #title-suffix>
        <DeliveryListSaveIndicators v-if="!loading" :list-number="loadedListNumber" :status-text="saveStatusText"
          :status-class="saveStatusClass" />
      </template>
      <button type="button" class="app-button-primary w-full bg-emerald-600 hover:bg-emerald-700" :disabled="finalizing || (!isDraft && !hasUnsavedChanges)"
        @click="openFinalizeConfirm">
        {{ finalizing ? (isDraft ? 'در حال ثبت تحویل...' : 'در حال ذخیره...') : (isDraft ? 'ثبت نهایی تحویل' : 'ذخیره') }}
      </button>
      <button type="button" class="app-button-secondary w-full" @click="goBack('/lists')">بازگشت</button>
    </AppRouteHeader>

    <AppContentState v-if="loading" loading message="در حال آماده‌سازی پیش‌نویس..." />

    <div v-else>
      <section class="draft-workspace app-panel overflow-visible">
        <div class="draft-information-grid">
          <label class="draft-field draft-field--customer draft-field--row-one-customer">
            <span class="draft-field__label">مشتری</span>
            <div class="draft-customer-control">
              <span v-if="form.customerId && !customerSearchOpen" class="draft-customer-selection">
                <button type="button" class="draft-customer-selected-name" title="تغییر مشتری"
                  @click="beginCustomerChange">{{ selectedCustomer?.name || form.customerName }}</button>
                <small v-if="selectedCustomer?.referrer" class="draft-customer-referrer">
                  {{ selectedCustomer.referrer }}
                </small>
              </span>
              <input v-show="!form.customerId || customerSearchOpen" ref="customerInputRef"
                v-model.trim="customerSearchValue" type="text" maxlength="255"
                placeholder="نام مشتری را وارد یا انتخاب کنید" autocomplete="off" role="combobox"
                aria-autocomplete="list" aria-controls="customer-search-results" :aria-expanded="customerSearchOpen"
                :aria-activedescendant="activeCustomerOptionId" @focus="openCustomerSearch"
                @input="handleCustomerSearchInput" @blur="closeCustomerSearch"
                @keydown.down.prevent="moveCustomerSelection(1)" @keydown.up.prevent="moveCustomerSelection(-1)"
                @keydown.enter.prevent="selectHighlightedCustomer"
                @keydown.escape.prevent="closeCustomerSearchImmediately" />
              <button v-if="!form.customerId || customerClearMode" type="button" title="ایجاد مشتری جدید"
                aria-label="ایجاد مشتری جدید" @click="showCustomerModal = true">+</button>
              <button v-else type="button" class="draft-customer-clear-button" title="پاک کردن انتخاب مشتری"
                aria-label="پاک کردن انتخاب مشتری" @mousedown.prevent @click="clearSelectedCustomer">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round"
                    d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
                </svg>
              </button>
              <button v-if="form.customerId && !customerClearMode" type="button" class="draft-customer-profile-button"
                title="مشاهده صفحه مشتری" aria-label="مشاهده صفحه مشتری" @mousedown.prevent
                @click="openCustomerProfile">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M14 5h5v5M19 5l-8 8" />
                  <path stroke-linecap="round" stroke-linejoin="round"
                    d="M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />
                </svg>
              </button>
            </div>
            <div v-if="customerSearchOpen" id="customer-search-results" class="draft-customer-results" role="listbox">
              <button v-for="(customerOption, customerIndex) in filteredCustomers"
                :id="customerOptionId(customerOption)" :key="customerOption.id" type="button" role="option"
                :class="{ 'draft-customer-result--active': customerActiveIndex === customerIndex }"
                :aria-selected="customerActiveIndex === customerIndex" @mouseenter="customerActiveIndex = customerIndex"
                @mousedown.prevent="selectCustomer(customerOption)">
                <span class="draft-customer-result__identity">
                  <span class="draft-customer-result__name">
                    <strong>{{ customerOption.name }}</strong>
                    <small v-if="customerOption.referrer">معرف: {{ customerOption.referrer }}</small>
                  </span>
                  <small v-if="Number(customerOption.balance_toman) > 0" class="draft-customer-result__debt">
                    بدهی: {{ formatCurrency(customerOption.balance_toman) }}
                  </small>
                  <small v-else-if="isExactPhoneMatch(customerOption)">تطبیق دقیق شماره تماس</small>
                </span>
                <span class="draft-customer-result__meta">
                  <small class="draft-customer-result__phone">{{ customerOption.phone || 'بدون شماره تماس' }}</small>
                </span>
              </button>
              <div v-if="!filteredCustomers.length" class="draft-customer-results__empty">
                مشتری‌ای با این عبارت پیدا نشد.
              </div>
            </div>
          </label>

          <label class="draft-field draft-field--row-one-date">
            <span class="draft-field__label">تاریخ تحویل</span>
            <JalaliDatePicker v-model="form.deliveryDate" input-class="draft-field__control" />
          </label>
          <label class="draft-field draft-field--row-one-time">
            <span class="draft-field__label">ساعت تحویل</span>
            <TimePicker24 v-model="form.deliveryTime" input-class="draft-field__control" />
          </label>
          <div class="draft-list-meta" :class="{ 'draft-list-meta--draft': isDraft }">
            <label class="draft-night-before draft-night-before--compact"
              :class="{ 'draft-night-before--active': form.nightBefore }">
              <input v-model="form.nightBefore" type="checkbox" />
              <span class="draft-night-before__switch" aria-hidden="true"><span></span></span>
              <strong>از فردا</strong>
            </label>
          </div>
          <div v-if="!isDraft" class="draft-field draft-field--readonly draft-field--staff">
            <span class="draft-field__label">تحویل‌دهنده</span>
            <span>{{ deliveredByName || 'ثبت نشده' }}</span>
          </div>
          <div v-if="!isDraft" class="draft-field draft-field--readonly draft-field--staff">
            <span class="draft-field__label">دریافت‌کننده</span>
            <span>{{ returnReceiverNames || 'هنوز دریافت ثبت نشده' }}</span>
          </div>
          <label class="draft-field draft-field--recipient">
            <span class="draft-field__label">تحویل‌گیرنده (اختیاری)</span>
            <div class="draft-customer-control">
              <input v-model="form.recipientName" type="text" maxlength="255" placeholder="نام را جست‌وجو یا تایپ کنید"
                autocomplete="off" role="combobox" aria-autocomplete="list" aria-controls="recipient-search-results"
                :aria-expanded="recipientSearchOpen" :aria-activedescendant="activeRecipientOptionId"
                @focus="openRecipientSearch" @input="recipientActiveIndex = -1" @blur="closeRecipientSearch"
                @keydown.down.prevent="moveRecipientSelection(1)" @keydown.up.prevent="moveRecipientSelection(-1)"
                @keydown.enter.prevent="selectHighlightedRecipient"
                @keydown.escape.prevent="closeRecipientSearchImmediately" />
            </div>
            <div v-if="recipientSearchOpen" id="recipient-search-results" class="draft-customer-results" role="listbox">
              <button v-for="(customerOption, recipientIndex) in filteredRecipients"
                :id="recipientOptionId(customerOption)" :key="customerOption.id" type="button" role="option"
                :class="{ 'draft-customer-result--active': recipientActiveIndex === recipientIndex }"
                :aria-selected="recipientActiveIndex === recipientIndex"
                @mouseenter="recipientActiveIndex = recipientIndex"
                @mousedown.prevent="selectRecipient(customerOption)">
                <span class="draft-customer-result__identity">
                  <span class="draft-customer-result__name">
                    <strong>{{ customerOption.name }}</strong>
                    <small v-if="customerOption.referrer">معرف: {{ customerOption.referrer }}</small>
                  </span>
                </span>
                <span class="draft-customer-result__meta">
                  <small class="draft-customer-result__phone">{{ customerOption.phone || 'بدون شماره تماس' }}</small>
                </span>
              </button>
              <div v-if="!filteredRecipients.length" class="draft-customer-results__empty">
                نامی پیدا نشد؛ می‌توانید همین متن را به‌عنوان تحویل‌گیرنده ثبت کنید.
              </div>
            </div>
          </label>
          <label class="draft-field draft-field--row-two-date">
            <span class="draft-field__label">تاریخ تقریبی برگشت</span>
            <JalaliDatePicker v-model="form.expectedReturnDate" :show-tomorrow-shortcut="true"
              input-class="draft-field__control" />
          </label>
          <label class="draft-field draft-field--row-two-time">
            <span class="draft-field__label">ساعت تقریبی برگشت</span>
            <TimePicker24 v-model="form.expectedReturnTime" input-class="draft-field__control" />
          </label>
          <div class="draft-notes-area">
            <label class="draft-field draft-field--notes draft-field--row-two-notes">
              <span class="draft-field__label">توضیحات لیست</span>
              <input v-model.trim="form.notes" class="draft-field__control" type="text" maxlength="5000"
                placeholder="توضیحات" />
            </label>
          </div>
        </div>

        <div ref="itemsSection" class="draft-table-wrap">
          <table class="draft-items-table unified-list-table">
            <thead>
              <tr>
                <th>ردیف</th>
                <th>محصول</th>
                <th class="quantity-column-heading">
                  <span class="quantity-heading quantity-heading--delivered">تحویلی</span>
                </th>
                <th class="quantity-column-heading">
                  <span class="quantity-heading quantity-heading--returned">برگشتی</span>
                </th>
                <th>مانده</th>
                <th>توضیحات</th>
                <th class="">
                  <label class="return-all-check">
                      <span>برگشت کامل</span>
                    <input v-if="!isDraft" type="checkbox" :checked="allReturnsSelected"
                      :disabled="!activeItems.some((item) => currentRemaining(item) > 0)"
                      @change="toggleAllReturns($event.target.checked)" />
                      </label>
                      </th>
                <th>عملیات</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(item, index) in displayItems" :key="item.localKey" class="draft-item-row"
                :class="{ 'draft-item-row--empty': !item.product_name_snapshot, 'unified-return-row--selected': !isDraft && returnEntryFor(item).returnQuantity > 0 }">
                <td class="draft-row-number">{{ formatNumber(index + 1) }}</td>
                <td class="draft-product-search-cell">
                  <div class="draft-product-search">
                    <svg class="draft-product-search__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      stroke-width="2">
                      <circle cx="11" cy="11" r="7" />
                      <path d="m20 20-3.5-3.5" />
                    </svg>
                    <input v-model.trim="rowSearchState[item.localKey].query" type="search" :data-product-search="index"
                      role="combobox" aria-autocomplete="list" :aria-expanded="rowSearchState[item.localKey].open"
                      :aria-controls="`product-results-${item.localKey}`"
                      :aria-activedescendant="activeProductOptionId(item)" placeholder="جست‌وجوی نام یا تگ محصول..."
                      @focus="openRowSearch(item)" @input="handleRowSearchInput(item)" @blur="closeRowSearch(item)"
                      @keydown.escape="rowSearchState[item.localKey].open = false"
                      @keydown.down.prevent="moveRowSearchSelection(item, 1)"
                      @keydown.up.prevent="moveRowSearchSelection(item, -1)"
                      @keydown.enter.prevent="selectHighlightedRowResult(item)" />
                    <div v-if="rowSearchState[item.localKey].open" :id="`product-results-${item.localKey}`"
                      class="draft-product-results" role="listbox">
                      <button v-for="(product, resultIndex) in searchableProductsForRow(item)"
                        :id="productOptionId(item, product)" :key="product.id" type="button"
                        class="draft-product-result"
                        :class="{ 'draft-product-result--active': rowSearchState[item.localKey].activeIndex === resultIndex }"
                        role="option" :aria-selected="rowSearchState[item.localKey].activeIndex === resultIndex"
                        @mouseenter="setRowSearchSelection(item, resultIndex)"
                        @mousedown.prevent="selectProductForRow(item, product)">
                        <span class="draft-product-result__name">{{ product.name }}</span>
                        <span v-if="product.tag" dir="ltr">{{ product.tag }}</span>
                        <strong>{{ formatCurrency(product.daily_price_toman) }}</strong>
                      </button>
                      <button v-if="rowSearchState[item.localKey].query.trim()" type="button"
                        class="draft-product-result" @mousedown.prevent="selectCustomProductForRow(item)">
                        <span class="draft-product-result__name">ثبت «{{ rowSearchState[item.localKey].query.trim() }}»
                          به صورت محصول آزاد</span>
                        <strong>قیمت در فاکتور</strong>
                      </button>
                      <div v-if="!searchableProductsForRow(item).length && !rowSearchState[item.localKey].query.trim()"
                        class="draft-product-results__empty">نام محصول را تایپ کنید.</div>
                    </div>
                  </div>
                </td>
                <td class="quantity-cell">
                  <div class="draft-stepper draft-stepper--compact draft-stepper--delivered">
                    <button type="button" :disabled="!item.product_name_snapshot"
                      @click="decrementQuantity(item)">−</button>
                    <input v-model.number="item.delivered_quantity" type="number" :min="aggregateReturned(item) || 1"
                      step="1" :disabled="!item.product_name_snapshot" />
                    <button type="button" :disabled="!item.product_name_snapshot"
                      @click="incrementQuantity(item)">+</button>
                  </div>
                </td>
                <td class="quantity-cell">
                  <span v-if="isDraft || !item.product_name_snapshot" class="return-stat return-stat--returned">۰</span>
                  <div v-else class="draft-stepper draft-stepper--compact draft-stepper--returned">
                    <button type="button" :disabled="displayReturnedQuantity(item) <= aggregateReturned(item)"
                      @click="changeCumulativeReturned(item, -1)">−</button>
                    <input :value="displayReturnedQuantity(item)" type="number" :min="aggregateReturned(item)"
                      :max="item.delivered_quantity" @input="setCumulativeReturned(item, $event.target.value)" />
                    <button type="button" :disabled="displayReturnedQuantity(item) >= item.delivered_quantity"
                      @click="changeCumulativeReturned(item, 1)">+</button>
                  </div>
                </td>
                <td><strong class="return-stat"
                    :class="remainingAfterReturn(item) ? 'return-stat--remaining' : 'return-stat--complete'">{{
                      formatNumber(isDraft ? item.delivered_quantity : remainingAfterReturn(item)) }}</strong></td>
                <td><input v-model.trim="item.notes" class="draft-table-input" type="text" maxlength="1000"
                    placeholder="اختیاری" :disabled="!item.product_name_snapshot" /></td>
                <td>
                  <label class="return-check"
                    :class="{ 'return-check--active': !isDraft && isFullReturnSelected(item), 'return-check--done': !isDraft && currentRemaining(item) === 0 }">
                    <input type="checkbox"
                      :checked="!isDraft && (isFullReturnSelected(item) || currentRemaining(item) === 0)"
                      :disabled="isDraft || currentRemaining(item) === 0"
                      @change="toggleFullReturn(item, $event.target.checked)" />
                    <span aria-hidden="true">✓</span>
                  </label>
                </td>
                <td>
                  <div class="draft-row-operations">
                    <button type="button" class="draft-delete-button" :title="deleteButtonTitle(item)"
                      aria-label="حذف قلم" :disabled="!canDeleteItem(item)" @click="requestRemoveProduct(item)">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M3 6h18" />
                        <path d="M8 6V4h8v2" />
                        <path d="m19 6-1 14H6L5 6" />
                        <path d="M10 11v5M14 11v5" />
                      </svg>
                    </button>
                    <button type="button" class="damage-action-button" :title="damageButtonTitle(item)"
                      aria-label="ثبت و پیگیری خسارت"
                      :class="{ 'damage-action-button--active': displayedDamageQuantity(item) > 0 }"
                      :disabled="isDraft || !item.product_name_snapshot || !canManageDamage(item)"
                      @click="openDamageDialog(item)">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path
                          d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-8 8l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 8-8z" />
                      </svg>
                      <span v-if="displayedDamageQuantity(item)" class="damage-action-button__badge">{{
                        formatNumber(displayedDamageQuantity(item)) }}</span>
                    </button>
                    <button type="button" class="item-schedule-button"
                      :class="{ 'item-schedule-button--custom': hasDifferentDeliveryDate(item) }"
                      :title="hasDifferentDeliveryDate(item) ? `تحویل با تاریخ متفاوت: ${item.deliveryDate} ${item.deliveryTime}` : 'تاریخ تحویل مطابق لیست'"
                      :aria-label="hasDifferentDeliveryDate(item) ? `ویرایش تاریخ تحویل متفاوت: ${item.deliveryDate} ${item.deliveryTime}` : 'ویرایش تاریخ تحویل محصول'"
                      :disabled="isDraft || !item.product_name_snapshot"
                      @click="openItemScheduleDialog(item)">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M8 2v4m8-4v4M3 10h18" />
                        <rect x="3" y="4" width="18" height="17" rx="2" />
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <footer class="draft-table-footer">
          <div class="draft-table-footer__actions">
            <div ref="addRowsMenuRef" class="draft-add-rows-control" @keydown.escape.stop="addRowsMenuOpen = false">
              <button type="button" class="draft-add-rows-control__main" @click="addRowsAndFocus(1)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <path d="M12 5v14M5 12h14" />
                </svg>
                <span>افزودن ردیف</span>
              </button>
              <button type="button" class="draft-add-rows-control__toggle" aria-label="انتخاب تعداد ردیف"
                :aria-expanded="addRowsMenuOpen" aria-haspopup="menu" @click="addRowsMenuOpen = !addRowsMenuOpen">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <path d="m7 10 5 5 5-5" />
                </svg>
              </button>
              <div v-if="addRowsMenuOpen" class="draft-add-rows-menu" role="menu">
                <button v-for="count in [5, 10, 20]" :key="count" type="button" role="menuitem"
                  @click="addRowsAndFocus(count)">
                  افزودن {{ formatNumber(count) }} ردیف
                </button>
              </div>
            </div>
            <button v-if="!isDraft" type="button" class="draft-register-return"
              :disabled="returning || !pendingReturnCount" @click="openReturnConfirm">
              ثبت دریافت‌ها
            </button>
            <span v-if="!isDraft" class="list-status-pill">{{ listDeliveryStatus }}</span>
          </div>
          <div class="draft-summary-group">
            <div v-if="!isDraft && primaryReturnAt" class="draft-return-date-card">
              <span>زمان برگشت بیشترین اقلام</span>
              <strong>{{ formatReturnSummaryDate(primaryReturnAt) }}</strong>
            </div>
            <div class="draft-price-summary">
              <div class="draft-estimated-price">
                <span>قیمت روزانه لیست</span>
                <strong>{{ formatCurrency(dailyListPrice) }}</strong>
              </div>
              <div class="draft-estimated-price draft-estimated-price--total">
                <span>{{ registeredReturnEvents.length ? (hasRemainingItems ? 'مبلغ اقلام برگشتی' : 'قیمت نهایی') : 'قیمت تقریبی' }}</span>
                <strong>{{ formatCurrency(registeredReturnEvents.length ? actualReturnedPrice : estimatedListPrice) }}</strong>
              </div>
            </div>
          </div>
        </footer>
        <section v-if="!embedded && !isDraft && registeredReturnEvents.length" class="return-history-panel">
          <div class="return-history-panel__heading">
            <div><strong>سوابق دریافت و بررسی سلامت</strong><span>جزئیات هر نوبت دریافت و خسارت</span>
            </div>
          </div>
          <article v-for="event in registeredReturnEvents" :key="event.id" class="return-event-card">
            <header>
              <div>
                <strong>{{ formatReturnEventDate(event.returned_at) }}</strong>
                <span>دریافت‌کننده: {{ event.received_by_name || '—' }}</span>
              </div>
              <button type="button" class="return-event-edit"
                :title="returnEventIsInvoiced(event) ? 'اصلاح وضعیت سلامت؛ تاریخ فاکتورشده ثابت می‌ماند' : 'ویرایش تاریخ و وضعیت سلامت'"
                @click="openReturnEventEditor(event)">
                {{ returnEventIsInvoiced(event) ? 'ویرایش سلامت' : 'ویرایش برگشت' }}
              </button>
            </header>
            <div class="return-event-card__items">
              <span v-for="item in event.items" :key="item.id"
                :class="{ 'return-event-item--damaged': Number(item.damaged_quantity) > 0 }">
                <b>{{ item.product_name_snapshot }}</b>
                {{ formatNumber(Number(item.healthy_quantity) + Number(item.damaged_quantity)) }} عدد
                <small v-if="Number(item.damaged_quantity)">({{ formatNumber(item.damaged_quantity) }} خسارتی)</small>
                <small v-if="item.invoice_excluded_at">(بدون هزینه، خارج از فاکتور)</small>
              </span>
            </div>
          </article>
        </section>
      </section>

      <p v-if="saveError" class="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
        {{ saveError }}
        <button type="button" class="mr-3 underline" @click="discardUnsavedChanges">لغو تغییرات ذخیره‌نشده</button>
      </p>
    </div>

    <ConfirmModal :is-open="isDraft && showFinalizeConfirm" title="ثبت نهایی تحویل" :message="finalizeConfirmMessage"
      :loading="finalizing" confirm-text="بله، تحویل ثبت شود" loading-text="در حال ثبت تحویل..."
      @confirm="confirmFinalize" @cancel="showFinalizeConfirm = false" />
    <ConfirmModal :is-open="showLeaveConfirm" title="تغییرات ذخیره‌نشده"
      message="تغییرات ذخیره‌نشده این لیست از بین می‌رود." confirm-text="خروج بدون ذخیره" cancel-text="ماندن"
      third-text="ذخیره و خروج" @confirm="resolveLeaveConfirm(true)" @cancel="resolveLeaveConfirm(false)"
      @third="saveAndLeave" />

    <CustomerFormModal :is-open="showCustomerModal" :existing-customers="invoiceStore.customers"
      @close="showCustomerModal = false" @saved="handleCustomerSaved" />

    <AppModal :is-open="showReturnConfirm" title="ثبت دریافت اقلام" size="sm" :busy="returning"
      @close="showReturnConfirm = false">
      <div class="return-confirm-form">
        <p>مقادیر ستون «دریافت» برای {{ formatNumber(pendingReturnCount) }} قلم ثبت می‌شود.</p>
        <div class="return-confirm-fields">
          <label class="draft-field">
            <span class="draft-field__label">تاریخ برگشت</span>
            <JalaliDatePicker v-model="returnDate" input-class="draft-field__control" />
          </label>
          <label class="draft-field">
            <span class="draft-field__label">ساعت برگشت</span>
            <TimePicker24 v-model="returnTime" input-class="draft-field__control" />
          </label>
        </div>
      </div>
      <template #footer>
        <button type="button" class="app-button-secondary" :disabled="returning"
          @click="showReturnConfirm = false">انصراف</button>
        <button type="button" class="app-button-primary" :disabled="returning" @click="submitInlineReturn">{{ returning
          ? 'در حال ثبت...' : 'تأیید دریافت' }}</button>
      </template>
    </AppModal>

    <AppModal :is-open="Boolean(editingReturnEvent)"
      :title="isFocusedDamageEdit ? 'ثبت خسارت محصول' : 'ویرایش سابقه برگشت'"
      :description="isFocusedDamageEdit ? focusedReturnEditItem?.product_name_snapshot || '' : 'تاریخ برگشت و نتیجه بررسی سلامت را اصلاح کنید'"
      size="lg" :busy="savingReturnEdit" @close="closeReturnEventEditor">
      <div class="return-event-editor">
        <section v-if="!isFocusedDamageEdit && !returnEventIsInvoiced(editingReturnEvent)" class="return-edit-section">
          <div class="return-edit-section__heading">
            <strong>زمان دریافت</strong>
            <span>تغییر این زمان برای همه اقلام این نوبت دریافت اعمال می‌شود.</span>
          </div>
          <div class="return-edit-datetime">
            <div class="return-edit-field"><span>تاریخ برگشت</span>
              <JalaliDatePicker v-model="editReturnDate" input-class="return-edit-control" />
            </div>
            <div class="return-edit-field"><span>ساعت برگشت</span>
              <TimePicker24 v-model="editReturnTime" input-class="return-edit-control" />
            </div>
          </div>
        </section>
        <div v-else-if="!isFocusedDamageEdit" class="invoiced-return-notice">
          تاریخ این برگشت در فاکتور استفاده شده و ثابت می‌ماند؛ نتیجه بررسی سلامت و شرح خسارت قابل اصلاح است.
        </div>
        <div v-if="!isFocusedDamageEdit" class="return-edit-section__heading">
          <strong>اقلام دریافت‌شده</strong>
          <span>{{ formatNumber(visibleEditReturnItems.length) }} محصول در این نوبت</span>
        </div>
        <section v-for="item in visibleEditReturnItems" :key="item.id" class="return-health-row"
          :class="{ 'return-health-row--single': isFocusedDamageEdit }">
          <div class="return-health-row__title"><strong>{{ item.product_name_snapshot }}</strong>
            <span>جمع برگشتی: {{ formatNumber(item.total_quantity) }} عدد</span>
          </div>
          <div class="return-health-row__fields">
            <label><span>تعداد خسارتی</span><input v-model.number="item.damaged_quantity" type="number" min="0"
                :max="item.total_quantity" :data-return-damage-item="item.id" /></label>
            <div v-if="!isFocusedDamageEdit" class="return-health-row__healthy"><span>تعداد سالم</span><strong>{{
              formatNumber(item.total_quantity - normalizedDamageQuantity(item)) }}</strong></div>
            <label class="return-health-row__notes"><span>شرح خسارت</span>
              <input v-model.trim="item.damage_notes" type="text" maxlength="2000"
                :disabled="normalizedDamageQuantity(item) === 0"
                :placeholder="normalizedDamageQuantity(item) ? 'نوع و شرح خسارت' : 'بدون خسارت'" /></label>
          </div>
        </section>
        <label v-if="!isFocusedDamageEdit" class="return-edit-notes"><span>یادداشت این برگشت</span>
          <textarea v-model.trim="editReturnNotes" rows="3" maxlength="5000"
            placeholder="توضیحات تکمیلی این نوبت دریافت"></textarea></label>
      </div>
      <template #footer>
        <button type="button" class="app-button-secondary" :disabled="savingReturnEdit"
          @click="closeReturnEventEditor">انصراف</button>
        <button type="button" class="app-button-primary" :disabled="savingReturnEdit" @click="saveReturnEventEdit">
          اعمال در صفحه
        </button>
      </template>
    </AppModal>

    <AppModal :is-open="Boolean(itemScheduleTarget)" :title="itemScheduleChoiceRequired ? 'تاریخ تحویل قلم جدید' : 'تاریخ تحویل محصول'"
      :description="itemScheduleChoiceRequired ? 'تاریخ لیست را تأیید کنید یا تاریخ و ساعت متفاوت وارد کنید.' : itemScheduleTarget?.product_name_snapshot || ''"
      size="md" dialog-class="item-date-dialog" @close="closeItemScheduleDialog">
      <div class="return-confirm-fields">
        <label class="draft-field"><span class="draft-field__label">تاریخ تحویل</span>
          <JalaliDatePicker v-model="itemScheduleDate" input-class="draft-field__control" />
        </label>
        <label class="draft-field"><span class="draft-field__label">ساعت تحویل</span>
          <TimePicker24 v-model="itemScheduleTime" input-class="draft-field__control" />
        </label>
      </div>
      <template #footer>
        <button type="button" class="app-button-secondary" @click="useOverallItemSchedule">ثبت با تاریخ لیست</button>
        <button type="button" class="app-button-secondary" @click="closeItemScheduleDialog">انصراف</button>
        <button type="button" class="app-button-primary" @click="saveItemSchedule">ثبت تاریخ</button>
      </template>
    </AppModal>

    <AppModal :is-open="Boolean(damageTarget)" title="ثبت و پیگیری خسارت"
      :description="damageTarget?.product_name_snapshot || ''" size="sm" @close="closeDamageDialog">
      <div class="damage-dialog-form">
        <div v-if="damageHistoryFor(damageTarget).length" class="damage-history">
          <strong>سوابق خسارت ثبت‌شده</strong>
          <div v-for="record in damageHistoryFor(damageTarget)" :key="record.id" class="damage-history__item">
            <div>
              <b>{{ formatNumber(record.damaged_quantity) }} عدد</b>
              <span>{{ formatReturnEventDate(record.returned_at) }}</span>
            </div>
            <p>{{ record.damage_notes }}</p>
          </div>
        </div>
        <template v-if="damageTarget && currentRemaining(damageTarget) > 0">
          <label>
            <span>تعداد خسارت</span>
            <input v-model.number="damageQuantity" type="number" min="1" :max="currentRemaining(damageTarget)" />
          </label>
          <label>
            <span>شرح خسارت</span>
            <textarea v-model.trim="damageDescription" rows="3" maxlength="2000"
              placeholder="نوع و شرح خسارت را بنویسید"></textarea>
          </label>
          <p class="damage-dialog-hint">پس از تأیید، تاریخ و ساعت دریافت مشخص می‌شود و خسارت در سابقه این قلم ثبت خواهد
            شد.</p>
        </template>
      </div>
      <template #footer>
        <button type="button" class="app-button-secondary" @click="closeDamageDialog">{{ damageTarget &&
          currentRemaining(damageTarget) > 0 ? 'انصراف' : 'بستن' }}</button>
        <button v-if="damageTarget && currentRemaining(damageTarget) > 0" type="button" class="app-button-primary"
          @click="saveDamageDialog">ادامه ثبت خسارت</button>
      </template>
    </AppModal>
  </div>
</template>

<script setup>
import AppRouteHeader from '../ui/AppRouteHeader.vue';
import DeliveryListSaveIndicators from './DeliveryListSaveIndicators.vue';
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { useReturnNavigation } from '../../composables/useReturnNavigation';
import { useToast } from 'vue-toastification';
import AppContentState from '../AppContentState.vue';
import ConfirmModal from '../ConfirmModal.vue';
import CustomerFormModal from '../CustomerFormModal.vue';
import AppModal from '../ui/AppModal.vue';
import JalaliDatePicker from '../JalaliDatePicker.vue';
import TimePicker24 from '../TimePicker24.vue';
import { useDeliveryListStore } from '../../stores/deliveryListStore';
import { useInvoiceStore } from '../../stores/invoiceStore';
import { useProductCatalogStore } from '../../stores/productCatalogStore';
import { deliveryListService } from '../../modules/delivery-lists/api/deliveryList.service';
import { getApiErrorMessage } from '../../utils/apiError';
import { getCurrentPersianDate, toGregorianDate, toPersianDate } from '../../utils/dateConverter';
import { calculateBillingDays } from '../../utils/billingDays';
import { normalizeTextDigits, toPersianDigits } from '../../utils/numberSearch';

const props = defineProps({
  embedded: { type: Boolean, default: false },
  initialList: { type: Object, default: null }
});
const emit = defineEmits(['saved', 'finalized']);
const route = useRoute();
const router = useRouter();
const goBack = useReturnNavigation();
const toast = useToast();
const draftStore = useDeliveryListStore();
const invoiceStore = useInvoiceStore();
const productStore = useProductCatalogStore();
const draftId = computed(() => Number(route.params.id));
const loading = ref(true);
const finalizing = ref(false);
const showFinalizeConfirm = ref(false);
const showCustomerModal = ref(false);
const customerSearchOpen = ref(false);
const customerClearMode = ref(false);
const customerInputDraft = ref('');
const recipientSearchOpen = ref(false);
const recipientActiveIndex = ref(-1);
const customerActiveIndex = ref(-1);
const customerInputRef = ref(null);
const selectedCustomerFinancial = ref(null);
const addRowsMenuOpen = ref(false);
const addRowsMenuRef = ref(null);
const rowSearchState = reactive({});
const returnEntryState = reactive({});
const registeredReturnEvents = ref([]);
const itemsSection = ref(null);
const returnDate = ref('');
const returnTime = ref('');
const returning = ref(false);
const showReturnConfirm = ref(false);
const damageTarget = ref(null);
const damageQuantity = ref(1);
const damageDescription = ref('');
const editingReturnEvent = ref(null);
const editReturnDate = ref('');
const editReturnTime = ref('');
const editReturnNotes = ref('');
const editReturnItems = ref([]);
const editReturnFocusItemId = ref(null);
const savingReturnEdit = ref(false);
const itemScheduleTarget = ref(null);
const itemScheduleDate = ref('');
const itemScheduleTime = ref('');
const itemScheduleChoiceRequired = ref(false);
const isFocusedDamageEdit = computed(() => Number(editReturnFocusItemId.value) > 0);
const focusedReturnEditItem = computed(() => editReturnItems.value
  .find((item) => Number(item.id) === Number(editReturnFocusItemId.value)) || null);
const visibleEditReturnItems = computed(() => (
  isFocusedDamageEdit.value && focusedReturnEditItem.value ? [focusedReturnEditItem.value] : editReturnItems.value
));
const saveStatus = ref('saved');
const saveError = ref('');
const lastSavedAt = ref('');
const currentVersion = ref(1);
const loadedStatus = ref('DRAFT');
const registeredInvoices = ref([]);
const showLeaveConfirm = ref(false);
let resolveLeave = null;
const loadedListNumber = ref('');
const deliveredByName = ref('');
const revision = ref(0);
const persistedRevision = ref(0);
const initialized = ref(false);
const hydrating = ref(false);
const billingCutoffMinutes = ref(660);
let autosaveTimer = null;
let savePromise = null;
let localItemCounter = 0;

const form = reactive({
  customerId: null,
  customerName: '',
  recipientName: '',
  deliveryDate: '',
  deliveryTime: '',
  expectedReturnDate: '',
  expectedReturnTime: '',
  nightBefore: false,
  notes: '',
  items: []
});

const activeItems = computed(() => form.items.filter((item) => item.product_name_snapshot.trim()));
const displayItems = computed(() => form.items);
const returnReceiverNames = computed(() => [...new Set(registeredReturnEvents.value
  .map((event) => event.received_by_name).filter(Boolean))].join('، '));
const isDraft = computed(() => loadedStatus.value === 'DRAFT');
const pendingReturnEdits = ref({});
const hasUnsavedChanges = computed(() => revision.value > persistedRevision.value || Object.keys(pendingReturnEdits.value).length > 0);
const customerSearchValue = computed({
  get: () => customerClearMode.value ? customerInputDraft.value : form.customerName,
  set: (value) => {
    if (customerClearMode.value) customerInputDraft.value = value;
    else form.customerName = value;
  }
});

const filteredCustomers = computed(() => {
  const query = customerSearchValue.value.trim().toLowerCase();
  const phoneQuery = normalizePhone(customerSearchValue.value);
  return invoiceStore.customers
    .filter((customerOption) => !query
      || String(customerOption.name || '').toLowerCase().includes(query)
      || (phoneQuery && normalizePhone(customerOption.phone).includes(phoneQuery))
      || String(customerOption.referrer || '').toLowerCase().includes(query))
    .sort((first, second) => {
      const priority = (customer) => {
        const name = String(customer.name || '').toLowerCase();
        if (name === query) return 0;
        if (name.startsWith(query)) return 1;
        if (name.includes(query)) return 2;
        if (phoneQuery && normalizePhone(customer.phone).includes(phoneQuery)) return 3;
        return 4;
      };
      return priority(first) - priority(second)
        || Number(Number(second.id) === Number(form.customerId))
        - Number(Number(first.id) === Number(form.customerId));
    })
    .slice(0, 8);
});
const filteredRecipients = computed(() => {
  const query = form.recipientName.trim().toLowerCase();
  const phoneQuery = normalizePhone(form.recipientName);
  return invoiceStore.customers.filter((customer) =>
    !query || String(customer.name || '').toLowerCase().includes(query)
    || (phoneQuery && normalizePhone(customer.phone).includes(phoneQuery))
    || String(customer.referrer || '').toLowerCase().includes(query)).slice(0, 8);
});

const activeRecipientOptionId = computed(() => {
  if (!recipientSearchOpen.value || recipientActiveIndex.value < 0) return undefined;
  const customer = filteredRecipients.value[recipientActiveIndex.value];
  return customer ? recipientOptionId(customer) : undefined;
});

function recipientOptionId(customer) { return `recipient-option-${customer.id}`; }
function openRecipientSearch() {
  recipientSearchOpen.value = true;
  if (recipientActiveIndex.value >= filteredRecipients.value.length) recipientActiveIndex.value = -1;
}
function closeRecipientSearchImmediately() {
  recipientSearchOpen.value = false;
  recipientActiveIndex.value = -1;
}
function closeRecipientSearch() { window.setTimeout(closeRecipientSearchImmediately, 120); }
function moveRecipientSelection(direction) {
  const results = filteredRecipients.value;
  recipientSearchOpen.value = true;
  if (!results.length) {
    recipientActiveIndex.value = -1;
    return;
  }
  const current = recipientActiveIndex.value;
  recipientActiveIndex.value = current < 0 || current >= results.length
    ? (direction > 0 ? 0 : results.length - 1)
    : (current + direction + results.length) % results.length;
  nextTick(() => document.getElementById(activeRecipientOptionId.value)?.scrollIntoView({ block: 'nearest' }));
}
function selectHighlightedRecipient() {
  if (!recipientSearchOpen.value) return;
  const selected = filteredRecipients.value[recipientActiveIndex.value] || filteredRecipients.value[0];
  if (selected) selectRecipient(selected);
}
function selectRecipient(customer) {
  form.recipientName = customer.name;
  closeRecipientSearchImmediately();
}

const selectedCustomer = computed(() => invoiceStore.customers
  .find((customer) => Number(customer.id) === Number(form.customerId)) || null);
const selectedCustomerSummary = computed(() => {
  if (Number(selectedCustomerFinancial.value?.customerId) === Number(form.customerId)) {
    return selectedCustomerFinancial.value.summary;
  }
  return {
    balance_toman: Number(selectedCustomer.value?.balance_toman) || 0,
    credit_toman: Number(selectedCustomer.value?.credit_toman) || 0,
    open_list_count: Number(selectedCustomer.value?.open_list_count) || 0
  };
});

const activeCustomerOptionId = computed(() => {
  if (!customerSearchOpen.value || customerActiveIndex.value < 0) return undefined;
  const customer = filteredCustomers.value[customerActiveIndex.value];
  return customer ? customerOptionId(customer) : undefined;
});

const estimatedBillingDays = computed(() => calculateBillingDays({
  deliveredAt: combineDateTime(form.deliveryDate, form.deliveryTime),
  returnedAt: combineDateTime(form.expectedReturnDate, form.expectedReturnTime),
  cutoffMinutes: billingCutoffMinutes.value,
  nightBefore: form.nightBefore
}));
const dailyListPrice = computed(() => activeItems.value.reduce((sum, item) => (
  sum
  + Math.max(1, Math.round(Number(item.delivered_quantity) || 1))
  * Math.max(0, Math.round(Number(item.daily_price_toman) || 0))
), 0));
const estimatedListPrice = computed(() => dailyListPrice.value * estimatedBillingDays.value);
const hasRemainingItems = computed(() => activeItems.value.some((item) => currentRemaining(item) > 0));
const actualReturnedPrice = computed(() => {
  const prices = new Map(activeItems.value.map((item) => [Number(item.id), Math.max(0, Number(item.daily_price_toman) || 0)]));
  return registeredReturnEvents.value.reduce((sum, event) => sum + (event.items || []).reduce((total, item) => (
    total + (Number(item.healthy_quantity || 0) + Number(item.damaged_quantity || 0))
      * Math.max(1, Number(item.final_charged_days) || 1)
      * (prices.get(Number(item.delivery_list_item_id)) || 0)
  ), 0), 0);
});
const primaryReturnAt = computed(() => {
  const quantities = new Map();
  registeredReturnEvents.value.forEach((event) => {
    const quantity = (event.items || []).reduce((sum, item) => sum
      + Number(item.healthy_quantity || 0) + Number(item.damaged_quantity || 0), 0);
    quantities.set(event.returned_at, (quantities.get(event.returned_at) || 0) + quantity);
  });
  return [...quantities.entries()].sort((a, b) => b[1] - a[1] || Date.parse(b[0]) - Date.parse(a[0]))[0]?.[0] || '';
});
const pendingReturnCount = computed(() => activeItems.value.filter((item) => returnEntryFor(item).returnQuantity > 0).length);
const allReturnsSelected = computed(() => {
  const remainingItems = activeItems.value.filter((item) => currentRemaining(item) > 0);
  return remainingItems.length > 0 && remainingItems.every((item) => isFullReturnSelected(item));
});
const listDeliveryStatus = computed(() => {
  if (loadedStatus.value === 'NEEDS_FOLLOW_UP') return 'نیاز به پیگیری';
  const remaining = activeItems.value.reduce((sum, item) => sum + currentRemaining(item), 0);
  if (!remaining) return 'برگشته';
  if (form.expectedReturnDate && Date.parse(combineDateTime(form.expectedReturnDate, form.expectedReturnTime)) < Date.now()) return 'نیاز به پیگیری';
  return registeredReturnEvents.value.length ? 'مانده' : 'تحویل شده';
});

const finalizeConfirmMessage = computed(() => {
  const debt = Number(selectedCustomerSummary.value.balance_toman) || 0;
  return `تحویل ${formatNumber(activeItems.value.length)} قلم برای «${form.customerName || 'مشتری نامشخص'}» ثبت شود؟ `
    + (debt > 0 ? `این مشتری ${formatCurrency(debt)} بدهی قبلی دارد. ` : 'این مشتری بدهی قبلی ندارد. ')
    + 'پس از ثبت، پیش‌نویس به لیست تحویل‌شده تبدیل می‌شود.';
});

const saveStatusClass = computed(() => ({
  saving: 'bg-blue-50 text-blue-700',
  dirty: 'bg-amber-50 text-amber-700',
  saved: 'bg-emerald-50 text-emerald-700',
  error: 'bg-rose-50 text-rose-700'
}[saveStatus.value]));

const saveStatusText = computed(() => {
  if (saveStatus.value === 'saving') return isDraft.value ? 'در حال ذخیره خودکار...' : 'در حال ذخیره...';
  if (saveStatus.value === 'dirty') return 'تغییرات در انتظار ذخیره';
  if (saveStatus.value === 'error') return isDraft.value ? 'ذخیره خودکار ناموفق' : 'ذخیره ناموفق';
  return lastSavedAt.value ? `ذخیره شد - ${formatSavedTime(lastSavedAt.value)}` : 'همه تغییرات ذخیره شده';
});
defineExpose({
  openFinalizeConfirm, openReturnEntry, openReturnEventEditorById, refreshAfterInvoiceChange,
  hasUnsavedChanges, finalizing, loadedListNumber, saveStatusText, saveStatusClass
});

watch(form, scheduleAutosave, { deep: true });

onMounted(async () => {
  window.addEventListener('keydown', focusProductSearchShortcut);
  window.addEventListener('beforeunload', warnBeforeUnload);
  document.addEventListener('pointerdown', closeAddRowsMenuOnOutside);
  loading.value = true;
  try {
    const [draft] = await Promise.all([
      props.initialList ? Promise.resolve(props.initialList) : draftStore.fetchDraft(draftId.value),
      // Financial badges in the customer search depend on the latest account
      // summary, so this page must not reuse a customer list cached by another
      // route before those fields were loaded or after a payment changed them.
      invoiceStore.fetchCustomers(),
      productStore.products.length ? Promise.resolve() : productStore.fetchCatalog()
    ]);
    await hydrateDraft(draft);
  } catch (_error) {
    toast.error(draftStore.error || 'آماده‌سازی پیش‌نویس انجام نشد');
    if (!props.embedded) router.replace('/lists');
  } finally {
    loading.value = false;
  }
});

onBeforeRouteLeave(async () => {
  if (savePromise) await savePromise;
  if (isDraft.value && await persistDraft()) return true;
  if (!hasUnsavedChanges.value) return true;
  showLeaveConfirm.value = true;
  return new Promise((resolve) => { resolveLeave = resolve; });
});

onBeforeUnmount(() => {
  clearTimeout(autosaveTimer);
  window.removeEventListener('keydown', focusProductSearchShortcut);
  window.removeEventListener('beforeunload', warnBeforeUnload);
  document.removeEventListener('pointerdown', closeAddRowsMenuOnOutside);
});

async function hydrateDraft(draft) {
  pendingReturnEdits.value = {};
  hydrating.value = true;
  const now = new Date();
  const today = getCurrentPersianDate();
  const defaultDate = `${today.year}/${String(today.month).padStart(2, '0')}/${String(today.day).padStart(2, '0')}`;
  const requestedCustomerId = Number(route.query.customer_id);
  const requestedCustomer = !draft.customer_id && requestedCustomerId
    ? invoiceStore.customers.find((item) => Number(item.id) === requestedCustomerId)
    : null;
  form.customerId = draft.customer_id || requestedCustomer?.id || null;
  form.customerName = draft.customer_name || draft.customer_name_snapshot || requestedCustomer?.name || '';
  customerClearMode.value = false;
  customerInputDraft.value = '';
  form.recipientName = draft.recipient_name || '';
  form.deliveryDate = draft.delivered_at ? toPersianDate(String(draft.delivered_at).slice(0, 10)) : defaultDate;
  form.deliveryTime = draft.delivered_at ? String(draft.delivered_at).slice(11, 16) : `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  billingCutoffMinutes.value = Number.isFinite(Number(draft.billing_cutoff_minutes_snapshot))
    ? Number(draft.billing_cutoff_minutes_snapshot)
    : 660;
  form.expectedReturnDate = draft.expected_return_at ? toPersianDate(String(draft.expected_return_at).slice(0, 10)) : '';
  form.expectedReturnTime = draft.expected_return_at
    ? String(draft.expected_return_at).slice(11, 16)
    : timeFromMinutes(billingCutoffMinutes.value);
  form.nightBefore = Boolean(draft.night_before);
  form.notes = draft.notes || '';
  loadedStatus.value = draft.status || 'DRAFT';
  deliveredByName.value = draft.delivered_by_name || '';
  registeredReturnEvents.value = Array.isArray(draft.return_events) ? draft.return_events : [];
  itemScheduleChoiceRequired.value = false;
  itemScheduleTarget.value = null;
  registeredInvoices.value = Array.isArray(draft.invoices) ? draft.invoices : [];
  Object.keys(returnEntryState).forEach((key) => delete returnEntryState[key]);
  form.items = (draft.items || []).map((item) => createItemRow(item));
  form.items.forEach((item) => initializeReturnEntry(item));
  if (loadedStatus.value === 'DRAFT' && form.items.length === 0) addRows(5);
  loadedListNumber.value = draft.list_number || '';
  currentVersion.value = Number(draft.version) || 1;
  lastSavedAt.value = draft.last_autosaved_at || '';
  saveError.value = '';
  saveStatus.value = 'saved';
  revision.value = 0;
  persistedRevision.value = 0;
  returnDate.value = defaultDate;
  returnTime.value = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  await nextTick();
  hydrating.value = false;
  initialized.value = true;
  if (form.customerId) refreshSelectedCustomerFinancial(form.customerId);
  if (!draft.delivered_at) scheduleAutosave();
}

function scheduleAutosave() {
  if (!initialized.value || hydrating.value) return;
  revision.value += 1;
  saveStatus.value = 'dirty';
  saveError.value = '';
  clearTimeout(autosaveTimer);
  if (isDraft.value) autosaveTimer = setTimeout(() => persistDraft(), 800);
}

async function persistDraft() {
  clearTimeout(autosaveTimer);
  if (!isDraft.value) {
    if (!hasUnsavedChanges.value) return true;
    if (activeItems.value.some((item) => !item.id && !item.deliveryDateConfirmed)) {
      saveError.value = 'برای قلم جدید، تاریخ و ساعت تحویل را تأیید کنید';
      saveStatus.value = 'error';
      return false;
    }
    if (savePromise) return savePromise;
    saveStatus.value = 'saving';
    const formChanged = revision.value > persistedRevision.value;
    const savingRevision = revision.value;
    const savingReturnEdits = { ...pendingReturnEdits.value };
    savePromise = deliveryListService.saveChanges(draftId.value, {
      version: currentVersion.value,
      draft: formChanged ? buildPayload() : null,
      return_edits: Object.entries(savingReturnEdits).map(([id, payload]) => ({ id: Number(id), payload }))
    }).then(async ({ data }) => {
      if (revision.value === savingRevision) {
        await hydrateDraft(data);
      } else {
        hydrating.value = true;
        syncPersistedItemIds(data.items || []);
        await nextTick();
        hydrating.value = false;
        currentVersion.value = Number(data.version);
        persistedRevision.value = savingRevision;
        for (const [id, payload] of Object.entries(savingReturnEdits)) {
          if (pendingReturnEdits.value[id] === payload) delete pendingReturnEdits.value[id];
        }
        saveStatus.value = 'dirty';
      }
      emit('saved', data);
      return true;
    }).catch((error) => {
      saveStatus.value = 'error';
      saveError.value = getApiErrorMessage(error, 'ذخیره تغییرات انجام نشد');
      return false;
    }).finally(() => { savePromise = null; });
    return savePromise;
  }
  if (!initialized.value || revision.value === persistedRevision.value) return true;
  if (savePromise) {
    const previousSaved = await savePromise;
    if (!previousSaved) return false;
    if (revision.value === persistedRevision.value) return true;
  }

  const savingRevision = revision.value;
  saveStatus.value = 'saving';
  syncCustomerId();
  const payload = buildPayload();
  savePromise = draftStore.saveDraft(draftId.value, payload).then(async (result) => {
    if (!result.success) {
      saveStatus.value = 'error';
      saveError.value = result.message;
      return false;
    }
    // Keep local rows linked to the records created by the first autosave.
    // Without this, the next autosave sends the same products with id=null and
    // the backend correctly rejects the duplicate active products.
    hydrating.value = true;
    syncPersistedItemIds(result.data.items || []);
    await nextTick();
    hydrating.value = false;
    currentVersion.value = Number(result.data.version);
    loadedStatus.value = result.data.status || loadedStatus.value;
    registeredInvoices.value = Array.isArray(result.data.invoices) ? result.data.invoices : registeredInvoices.value;
    loadedListNumber.value = result.data.list_number || loadedListNumber.value;
    persistedRevision.value = savingRevision;
    lastSavedAt.value = result.data.last_autosaved_at || new Date().toISOString();
    saveStatus.value = revision.value === savingRevision ? 'saved' : 'dirty';
    saveError.value = '';
    emit('saved', result.data);
    return true;
  });
  const saved = await savePromise;
  savePromise = null;
  if (saved && isDraft.value && revision.value > persistedRevision.value) {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => persistDraft(), 300);
  }
  return saved;
}

async function refreshAfterInvoiceChange(updatedList) {
  if (savePromise) await savePromise;
  const latestList = Number(updatedList.version) < currentVersion.value
    ? draftStore.currentDraft || updatedList : updatedList;
  currentVersion.value = Math.max(Number(latestList.version) || 0, currentVersion.value);
  registeredInvoices.value = Array.isArray(latestList.invoices) ? latestList.invoices : [];
  saveError.value = '';
  if (hasUnsavedChanges.value) {
    saveStatus.value = 'dirty';
    return true;
  }
  await hydrateDraft(latestList);
  return true;
}

function resolveLeaveConfirm(leave) {
  showLeaveConfirm.value = false;
  const resolve = resolveLeave;
  resolveLeave = null;
  resolve?.(leave);
}

async function saveAndLeave() {
  if (!await persistDraft()) return toast.error(saveError.value || 'ذخیره تغییرات انجام نشد');
  resolveLeaveConfirm(true);
}

function warnBeforeUnload(event) {
  if (!hasUnsavedChanges.value) return;
  event.preventDefault();
  event.returnValue = '';
}

async function discardUnsavedChanges() {
  clearTimeout(autosaveTimer);
  if (savePromise) await savePromise;
  const result = await draftStore.getListDetails(draftId.value);
  if (!result.success) return toast.error(result.message);
  await hydrateDraft(result.data);
  emit('saved', result.data);
  toast.info('تغییرات ذخیره‌نشده لغو شد');
}

function syncPersistedItemIds(savedItems) {
  const unused = savedItems.filter((item) => !form.items.some((row) => Number(row.id) === Number(item.id)));
  form.items.forEach((item) => {
    if (item.id || !item.product_name_snapshot) return;
    const index = unused.findIndex((saved) => item.product_id
      ? Number(saved.product_id) === Number(item.product_id)
      : !saved.product_id && saved.product_name_snapshot === item.product_name_snapshot);
    if (index >= 0) item.id = unused.splice(index, 1)[0].id;
  });
}

function buildPayload() {
  return {
    version: currentVersion.value,
    customer_id: form.customerId || null,
    customer_name_snapshot: form.customerName || null,
    recipient_name: form.recipientName.trim() || null,
    delivered_at: combineDateTime(form.deliveryDate, form.deliveryTime),
    expected_return_at: combineDateTime(form.expectedReturnDate, form.expectedReturnTime),
    night_before: form.nightBefore,
    notes: form.notes || null,
    items: activeItems.value.map((item) => ({
      id: item.id || null,
      product_id: item.product_id ? Number(item.product_id) : null,
      product_name_snapshot: item.product_name_snapshot,
      daily_price_toman: Math.max(0, Math.round(Number(item.daily_price_toman) || 0)),
      delivered_quantity: Math.max(1, Math.round(Number(item.delivered_quantity) || 1)),
      delivered_at: combineDateTime(item.deliveryDate, item.deliveryTime),
      remaining_expected_return_at: null,
      notes: item.notes || null
    }))
  };
}

function syncCustomerId() {
  const normalized = form.customerName.trim().toLowerCase();
  if (selectedCustomer.value && String(selectedCustomer.value.name || '').trim().toLowerCase() === normalized) return;
  const exactMatches = invoiceStore.customers.filter((item) => (
    String(item.name || '').trim().toLowerCase() === normalized
  ));
  form.customerId = exactMatches.length === 1 ? exactMatches[0].id : null;
}

function openCustomerSearch() {
  const wasOpen = customerSearchOpen.value;
  customerSearchOpen.value = true;
  if (customerActiveIndex.value >= filteredCustomers.value.length) customerActiveIndex.value = -1;
  if (!wasOpen) {
    invoiceStore.fetchCustomers().catch(() => {
      toast.error(invoiceStore.error || 'به‌روزرسانی حساب مشتریان انجام نشد');
    });
  }
}

function handleCustomerSearchInput() {
  if (!customerClearMode.value) syncCustomerId();
  customerActiveIndex.value = -1;
  openCustomerSearch();
}

function customerOptionId(customerOption) {
  return `customer-option-${customerOption.id}`;
}

function moveCustomerSelection(direction) {
  const results = filteredCustomers.value;
  customerSearchOpen.value = true;
  if (!results.length) {
    customerActiveIndex.value = -1;
    return;
  }
  const current = Number(customerActiveIndex.value);
  if (!Number.isInteger(current) || current < 0 || current >= results.length) {
    customerActiveIndex.value = direction > 0 ? 0 : results.length - 1;
  } else {
    customerActiveIndex.value = (current + direction + results.length) % results.length;
  }
  nextTick(() => {
    document.getElementById(activeCustomerOptionId.value)?.scrollIntoView({ block: 'nearest' });
  });
}

function selectHighlightedCustomer() {
  if (!customerSearchOpen.value) return;
  const selected = filteredCustomers.value[customerActiveIndex.value] || filteredCustomers.value[0];
  if (selected) selectCustomer(selected);
}

function selectCustomer(customerOption) {
  form.customerId = customerOption.id;
  form.customerName = customerOption.name;
  customerClearMode.value = false;
  customerInputDraft.value = '';
  customerSearchOpen.value = false;
  customerActiveIndex.value = -1;
  refreshSelectedCustomerFinancial(customerOption.id);
}

function closeCustomerSearchImmediately() {
  customerSearchOpen.value = false;
  customerActiveIndex.value = -1;
  customerClearMode.value = false;
  customerInputDraft.value = '';
}

function closeCustomerSearch() {
  window.setTimeout(closeCustomerSearchImmediately, 120);
}

async function openCustomerProfile() {
  syncCustomerId();
  if (!form.customerId) return toast.info('ابتدا یک مشتری را از فهرست انتخاب کنید');
  closeCustomerSearchImmediately();
  if (isDraft.value && !(await persistDraft())) return toast.error('ذخیره لیست پیش از ورود به صفحه مشتری انجام نشد');
  router.push(`/customer/${form.customerId}`);
}

function beginCustomerChange() {
  openCustomerSearch();
  nextTick(() => customerInputRef.value?.focus());
}

function clearSelectedCustomer() {
  customerClearMode.value = true;
  customerInputDraft.value = '';
  openCustomerSearch();
  nextTick(() => {
    customerInputRef.value?.focus();
  });
}

function isExactPhoneMatch(customer) {
  const queryPhone = normalizePhone(customerSearchValue.value);
  return queryPhone.length >= 10 && queryPhone === normalizePhone(customer.phone);
}

async function refreshSelectedCustomerFinancial(customerId) {
  const requestedId = Number(customerId);
  if (!requestedId) {
    selectedCustomerFinancial.value = null;
    return null;
  }
  try {
    const workflow = await invoiceStore.fetchCustomerWorkflow(requestedId);
    if (Number(form.customerId) !== requestedId) return null;
    selectedCustomerFinancial.value = {
      customerId: requestedId,
      summary: {
        balance_toman: Number(workflow.summary?.balance_toman) || 0,
        credit_toman: Number(workflow.summary?.credit_toman) || 0,
        open_list_count: Number(workflow.summary?.open_list_count) || 0
      }
    };
    const customerIndex = invoiceStore.customers.findIndex((customer) => Number(customer.id) === requestedId);
    if (customerIndex !== -1) {
      invoiceStore.customers[customerIndex] = {
        ...invoiceStore.customers[customerIndex],
        ...selectedCustomerFinancial.value.summary
      };
    }
    return selectedCustomerFinancial.value.summary;
  } catch (_error) {
    if (Number(form.customerId) === requestedId) {
      toast.error(invoiceStore.error || 'بررسی وضعیت مالی مشتری انجام نشد');
    }
    return null;
  }
}

function normalizePhone(value) {
  const digits = String(value || '')
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');
  if (digits.startsWith('0098')) return `0${digits.slice(4)}`;
  if (digits.startsWith('98') && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.startsWith('9') && digits.length === 10) return `0${digits}`;
  return digits;
}

function createItemRow(item = {}) {
  const localKey = nextLocalKey();
  rowSearchState[localKey] = {
    query: item.product_name_snapshot || '',
    open: false,
    activeIndex: -1
  };
  return {
    localKey,
    id: item.id || null,
    product_id: item.product_id || null,
    product_name_snapshot: item.product_name_snapshot || '',
    daily_price_toman: Number(item.daily_price_toman) || 0,
    delivered_quantity: Math.max(1, Math.round(Number(item.delivered_quantity) || 1)),
    healthy_returned_quantity: Math.max(0, Math.round(Number(item.healthy_returned_quantity) || 0)),
    damaged_quantity: Math.max(0, Math.round(Number(item.damaged_quantity) || 0)),
    billedItemDays: Number(item.billed_item_days) || 0,
    minimumChargedDays: Number(item.minimum_charged_days) || 0,
    maximumChargedDays: Number(item.maximum_charged_days) || 0,
    deliveryDate: item.delivered_at ? toPersianDate(String(item.delivered_at).slice(0, 10)) : '',
    deliveryTime: item.delivered_at ? String(item.delivered_at).slice(11, 16) : '',
    deliveryDateConfirmed: Boolean(item.id || loadedStatus.value === 'DRAFT'),
    notes: item.notes || ''
  };
}

function addRows(count) {
  const rows = Array.from({ length: Number(count) || 0 }, () => createItemRow());
  form.items.push(...rows);
}

function addRowsAndFocus(count) {
  const firstNewRowIndex = form.items.length;
  addRows(count);
  addRowsMenuOpen.value = false;
  nextTick(() => {
    document.querySelector(`[data-product-search="${firstNewRowIndex}"]`)?.focus();
  });
}

function closeAddRowsMenuOnOutside(event) {
  if (!addRowsMenuOpen.value || addRowsMenuRef.value?.contains(event.target)) return;
  addRowsMenuOpen.value = false;
}

function searchableProductsForRow(item) {
  const query = normalizeTextDigits(rowSearchState[item.localKey]?.query).trim().toLowerCase();
  return productStore.products
    .filter((product) => !query || [product.name, product.tag].some(
      (value) => normalizeTextDigits(value).toLowerCase().includes(query)))
    .slice(0, 8);
}

function openRowSearch(item) {
  const state = rowSearchState[item.localKey];
  state.open = true;
  const resultCount = searchableProductsForRow(item).length;
  if (!resultCount) state.activeIndex = -1;
  else if (state.activeIndex >= resultCount) state.activeIndex = -1;
}

function handleRowSearchInput(item) {
  rowSearchState[item.localKey].activeIndex = -1;
  openRowSearch(item);
}

function selectProductForRow(item, product) {
  if (!product) return;
  item.product_id = product.id;
  item.product_name_snapshot = product.name;
  item.daily_price_toman = Number(product.daily_price_toman) || 0;
  item.delivered_quantity = Math.max(1, Number(item.delivered_quantity) || 1);
  rowSearchState[item.localKey].query = product.name;
  rowSearchState[item.localKey].open = false;
  rowSearchState[item.localKey].activeIndex = -1;
  if (!isDraft.value && !item.id) openItemScheduleDialog(item, true);
}

function selectCustomProductForRow(item) {
  const name = toPersianDigits(rowSearchState[item.localKey].query.trim());
  if (!name) return;
  item.product_id = null;
  item.product_name_snapshot = name;
  item.daily_price_toman = 0;
  item.delivered_quantity = Math.max(1, Number(item.delivered_quantity) || 1);
  rowSearchState[item.localKey].open = false;
  rowSearchState[item.localKey].activeIndex = -1;
  if (!isDraft.value && !item.id) openItemScheduleDialog(item, true);
}

function productOptionId(item, product) {
  return `product-option-${item.localKey}-${product.id}`;
}

function activeProductOptionId(item) {
  const state = rowSearchState[item.localKey];
  if (!state?.open || state.activeIndex < 0) return undefined;
  const product = searchableProductsForRow(item)[state.activeIndex];
  return product ? productOptionId(item, product) : undefined;
}

function setRowSearchSelection(item, index) {
  rowSearchState[item.localKey].activeIndex = index;
}

function moveRowSearchSelection(item, direction) {
  const results = searchableProductsForRow(item);
  const state = rowSearchState[item.localKey];
  state.open = true;
  if (!results.length) {
    state.activeIndex = -1;
    return;
  }
  const current = Number(state.activeIndex);
  if (!Number.isInteger(current) || current < 0 || current >= results.length) {
    state.activeIndex = direction > 0 ? 0 : results.length - 1;
  } else {
    state.activeIndex = (current + direction + results.length) % results.length;
  }
  nextTick(() => {
    document.getElementById(activeProductOptionId(item))?.scrollIntoView({ block: 'nearest' });
  });
}

function selectHighlightedRowResult(item) {
  const results = searchableProductsForRow(item);
  const state = rowSearchState[item.localKey];
  const selected = results[state.activeIndex] || results[0];
  if (selected) selectProductForRow(item, selected);
  else if (state.query.trim()) selectCustomProductForRow(item);
}

function closeRowSearch(item) {
  const state = rowSearchState[item.localKey];
  const name = state.query.trim();
  if (name && name !== item.product_name_snapshot) {
    const matchingProduct = searchableProductsForRow(item).find((product) => product.name === name);
    if (matchingProduct) selectProductForRow(item, matchingProduct);
    else selectCustomProductForRow(item);
  }
  state.open = false;
  state.query = item.product_name_snapshot || '';
}

function focusProductSearchShortcut(event) {
  if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable) return;
  event.preventDefault();
  document.querySelector('[data-product-search="0"]')?.focus();
}

function incrementQuantity(item) {
  item.delivered_quantity = Math.max(1, Math.round(Number(item.delivered_quantity) || 1)) + 1;
}

function decrementQuantity(item) {
  item.delivered_quantity = Math.max(aggregateReturned(item) || 1, Math.round(Number(item.delivered_quantity) || 1) - 1);
}

function initializeReturnEntry(item) {
  if (!returnEntryState[item.localKey]) {
    returnEntryState[item.localKey] = {
      returnQuantity: 0,
      damagedQuantity: 0,
      damageNotes: ''
    };
  }
  return returnEntryState[item.localKey];
}

function returnEntryFor(item) {
  return initializeReturnEntry(item);
}

function aggregateReturned(item) {
  return Math.max(0,
    Math.round(Number(item.healthy_returned_quantity) || 0)
    + Math.round(Number(item.damaged_quantity) || 0));
}

function currentRemaining(item) {
  return Math.max(0, Math.round(Number(item.delivered_quantity) || 0) - aggregateReturned(item));
}

function remainingAfterReturn(item) {
  return Math.max(0, currentRemaining(item) - returnEntryFor(item).returnQuantity);
}

function displayReturnedQuantity(item) {
  return aggregateReturned(item) + returnEntryFor(item).returnQuantity;
}

function displayedDamageQuantity(item) {
  return Math.max(0, Math.round(Number(item.damaged_quantity) || 0)) + returnEntryFor(item).damagedQuantity;
}

function damageHistoryFor(item) {
  if (!item?.id) return [];
  return registeredReturnEvents.value.flatMap((event) => (event.items || [])
    .filter((record) => Number(record.delivery_list_item_id) === Number(item.id) && Number(record.damaged_quantity) > 0)
    .map((record) => ({ ...record, returned_at: event.returned_at })));
}

function formatReturnEventDate(value) {
  if (!value) return '';
  const text = String(value);
  const date = toPersianDate(text.slice(0, 10));
  const time = text.slice(11, 16);
  return `${date}${time ? ` - ${time}` : ''}`;
}

function formatReturnSummaryDate(value) {
  if (!value) return '';
  const date = toPersianDate(String(value).slice(0, 10));
  const time = String(value).slice(11, 16);
  return toPersianDigits(`${date}، ساعت ${time}`);
}

function returnEventIsInvoiced(event) {
  return (event?.items || []).some((item) => Number(item.rental_invoice_id) > 0);
}

function normalizedDamageQuantity(item) {
  return Math.min(Number(item.total_quantity) || 0, Math.max(0, Math.round(Number(item.damaged_quantity) || 0)));
}

function openReturnEventEditorById(eventId) {
  const event = registeredReturnEvents.value.find((item) => Number(item.id) === Number(eventId));
  if (event) openReturnEventEditor(event);
}

async function openReturnEventEditor(event, focusItemId = null) {
  if (!event) return;
  editingReturnEvent.value = event;
  editReturnFocusItemId.value = focusItemId;
  editReturnDate.value = toPersianDate(String(event.returned_at).slice(0, 10));
  editReturnTime.value = String(event.returned_at).slice(11, 16);
  editReturnNotes.value = event.notes || '';
  editReturnItems.value = (event.items || []).map((item) => ({
    ...item,
    total_quantity: Number(item.healthy_quantity) + Number(item.damaged_quantity),
    damaged_quantity: Number(item.damaged_quantity) || 0,
    damage_notes: item.damage_notes || ''
  }));
  if (focusItemId) {
    await nextTick();
    const input = document.querySelector(`[data-return-damage-item="${Number(focusItemId)}"]`);
    input?.focus();
    input?.select();
  }
}

function closeReturnEventEditor() {
  if (savingReturnEdit.value) return;
  editingReturnEvent.value = null;
  editReturnItems.value = [];
  editReturnFocusItemId.value = null;
}

async function saveReturnEventEdit() {
  if (!editingReturnEvent.value || savingReturnEdit.value) return;
  const returnedAt = combineDateTime(editReturnDate.value, editReturnTime.value);
  if (!returnedAt || Date.parse(returnedAt) < Date.parse(combineDateTime(form.deliveryDate, form.deliveryTime))) {
    return toast.error('زمان برگشت نمی‌تواند قبل از زمان تحویل باشد');
  }
  const invalidDamage = editReturnItems.value.find((item) => (
    normalizedDamageQuantity(item) > 0 && !String(item.damage_notes || '').trim()
  ));
  if (invalidDamage) return toast.error(`شرح خسارت «${invalidDamage.product_name_snapshot}» را وارد کنید`);
  const payload = {
    returned_at: returnedAt,
    notes: editReturnNotes.value || null,
    items: editReturnItems.value.map((item) => {
      const damaged = normalizedDamageQuantity(item);
      return {
        id: Number(item.id),
        healthy_quantity: Number(item.total_quantity) - damaged,
        damaged_quantity: damaged,
        damage_notes: damaged ? String(item.damage_notes || '').trim() : null
      };
    })
  };
  pendingReturnEdits.value = { ...pendingReturnEdits.value, [editingReturnEvent.value.id]: payload };
  registeredReturnEvents.value = registeredReturnEvents.value.map((event) =>
    Number(event.id) === Number(editingReturnEvent.value.id)
      ? {
        ...event, returned_at: returnedAt, notes: payload.notes,
        items: event.items.map((item) => {
          const change = payload.items.find((entry) => entry.id === Number(item.id));
          return change ? { ...item, ...change } : item;
        })
      }
      : event);
  hydrating.value = true;
  form.items.forEach((item) => {
    item.damaged_quantity = registeredReturnEvents.value.reduce((sum, event) => sum +
      (event.items || []).filter((entry) => Number(entry.delivery_list_item_id) === Number(item.id))
        .reduce((itemSum, entry) => itemSum + Number(entry.damaged_quantity || 0), 0), 0);
  });
  await nextTick();
  hydrating.value = false;
  scheduleAutosave();
  closeReturnEventEditor();
  toast.info('تغییر خسارت در صفحه اعمال شد؛ برای ثبت نهایی دکمه ذخیره را بزنید');
}

function hasDifferentDeliveryDate(item) {
  return Boolean(item?.deliveryDate && (item.deliveryDate !== form.deliveryDate || item.deliveryTime !== form.deliveryTime));
}

function openItemScheduleDialog(item, requiresChoice = false) {
  itemScheduleTarget.value = item;
  itemScheduleDate.value = item.deliveryDate || form.deliveryDate;
  itemScheduleTime.value = item.deliveryTime || form.deliveryTime;
  itemScheduleChoiceRequired.value = requiresChoice;
}

function closeItemScheduleDialog() {
  const itemKey = itemScheduleTarget.value?.localKey;
  if (itemScheduleChoiceRequired.value && itemScheduleTarget.value) {
    const item = itemScheduleTarget.value;
    item.product_id = null;
    item.product_name_snapshot = '';
    item.daily_price_toman = 0;
    item.deliveryDate = '';
    item.deliveryTime = '';
    rowSearchState[item.localKey].query = '';
  }
  itemScheduleTarget.value = null;
  itemScheduleDate.value = '';
  itemScheduleTime.value = '';
  itemScheduleChoiceRequired.value = false;
  nextTick(() => {
    if (itemKey && rowSearchState[itemKey]) rowSearchState[itemKey].open = false;
  });
}

function saveItemSchedule() {
  if (!itemScheduleTarget.value || !itemScheduleDate.value || !itemScheduleTime.value) {
    return toast.error('تاریخ و ساعت تحویل محصول را وارد کنید');
  }
  const selectedAt = combineDateTime(itemScheduleDate.value, itemScheduleTime.value);
  const listAt = combineDateTime(form.deliveryDate, form.deliveryTime);
  if (!selectedAt || !listAt || Date.parse(selectedAt) < Date.parse(listAt)) {
    return toast.error('تاریخ تحویل محصول نمی‌تواند قبل از تاریخ تحویل لیست باشد');
  }
  itemScheduleTarget.value.deliveryDate = itemScheduleDate.value;
  itemScheduleTarget.value.deliveryTime = itemScheduleTime.value;
  itemScheduleTarget.value.deliveryDateConfirmed = true;
  itemScheduleChoiceRequired.value = false;
  closeItemScheduleDialog();
}

function useOverallItemSchedule() {
  if (!itemScheduleTarget.value) return;
  itemScheduleTarget.value.deliveryDate = '';
  itemScheduleTarget.value.deliveryTime = '';
  itemScheduleTarget.value.deliveryDateConfirmed = true;
  itemScheduleChoiceRequired.value = false;
  closeItemScheduleDialog();
}

function canDeleteItem(item) {
  return Boolean(item.product_name_snapshot) || form.items.length > 5;
}

function deleteButtonTitle(item) {
  if (deletionBlockReason(item)) return deletionBlockReason(item);
  return aggregateReturned(item) > 0
    ? 'حذف قلم و سابقه برگشت آن؛ اگر در فاکتور یا خسارت ثبت شده باشد ابتدا آن سابقه را اصلاح کنید'
    : 'حذف قلم';
}

function deletionBlockReason(item) {
  if (!item.id) return '';
  const invoice = registeredInvoices.value.find((entry) => (entry.lines || [])
    .some((line) => Number(line.delivery_list_item_id) === Number(item.id)));
  if (invoice?.settlement_status === 'PAID') {
    return 'این قلم در فاکتور پرداخت‌شده است. ابتدا پرداخت را باطل کنید، سپس قلم را از فاکتور و لیست حذف کنید.';
  }
  if (invoice) return 'این قلم در فاکتور فعال است. ابتدا آن را از فاکتور حذف کنید.';
  if (returnEventsForItem(item).some((event) => (event.items || [])
    .some((record) => Number(record.delivery_list_item_id) === Number(item.id)
      && Number(record.damaged_quantity) > 0))) {
    return 'برای این قلم خسارت ثبت شده است. ابتدا سابقه خسارت را اصلاح کنید.';
  }
  return '';
}

function requestRemoveProduct(item) {
  const reason = deletionBlockReason(item);
  if (reason) return toast.warning(reason);
  removeProduct(item.localKey);
}

function isFullReturnSelected(item) {
  const remaining = currentRemaining(item);
  return remaining > 0 && returnEntryFor(item).returnQuantity === remaining;
}

function toggleFullReturn(item, checked) {
  setReturnQuantity(item, checked ? currentRemaining(item) : 0);
}

function toggleAllReturns(checked) {
  activeItems.value.forEach((item) => {
    if (currentRemaining(item) > 0) setReturnQuantity(item, checked ? currentRemaining(item) : 0);
  });
}

function setReturnQuantity(item, value) {
  const state = returnEntryFor(item);
  state.returnQuantity = Math.min(currentRemaining(item), Math.max(0, Math.round(Number(value) || 0)));
  state.damagedQuantity = Math.min(state.damagedQuantity, state.returnQuantity);
}

function setCumulativeReturned(item, value) {
  const normalized = Math.min(
    Math.max(aggregateReturned(item), Math.round(Number(value) || 0)),
    Math.max(aggregateReturned(item), Math.round(Number(item.delivered_quantity) || 0))
  );
  setReturnQuantity(item, normalized - aggregateReturned(item));
}

function changeCumulativeReturned(item, amount) {
  setCumulativeReturned(item, displayReturnedQuantity(item) + amount);
}

async function openReturnEntry() {
  await nextTick();
  itemsSection.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function openReturnConfirm() {
  if (!pendingReturnCount.value) return toast.info('ابتدا تعداد دریافت را در جدول وارد کنید');
  showReturnConfirm.value = true;
}

function returnEventsForItem(item) {
  return registeredReturnEvents.value.filter((event) => (event.items || [])
    .some((record) => Number(record.delivery_list_item_id) === Number(item?.id)));
}

function canManageDamage(item) {
  return currentRemaining(item) > 0 || returnEventsForItem(item).length > 0;
}

function damageButtonTitle(item) {
  if (currentRemaining(item) > 0) return 'ثبت خسارت برای کالای در حال برگشت';
  const event = returnEventsForItem(item)[0];
  if (event && returnEventIsInvoiced(event)) return 'اصلاح وضعیت سلامت کالای فاکتور‌شده';
  return 'اصلاح وضعیت سلامت کالای برگشت‌خورده';
}

function openDamageDialog(item) {
  if (currentRemaining(item) <= 0) {
    const events = returnEventsForItem(item);
    const targetEvent = events[0];
    if (targetEvent) return openReturnEventEditor(targetEvent,
      targetEvent.items.find((record) => Number(record.delivery_list_item_id) === Number(item.id))?.id);
    return toast.info('سابقه برگشتی برای این محصول پیدا نشد');
  }
  const state = returnEntryFor(item);
  damageTarget.value = item;
  damageQuantity.value = state.damagedQuantity || 1;
  damageDescription.value = state.damageNotes || '';
}

function closeDamageDialog() {
  damageTarget.value = null;
  damageQuantity.value = 1;
  damageDescription.value = '';
}

function saveDamageDialog() {
  const item = damageTarget.value;
  if (!item) return;
  const quantity = Math.min(currentRemaining(item), Math.max(1, Math.round(Number(damageQuantity.value) || 0)));
  if (!damageDescription.value.trim()) return toast.error('توضیح خسارت را وارد کنید');
  const state = returnEntryFor(item);
  state.returnQuantity = Math.max(state.returnQuantity, quantity);
  state.damagedQuantity = quantity;
  state.damageNotes = damageDescription.value.trim();
  closeDamageDialog();
  showReturnConfirm.value = true;
}

async function submitInlineReturn() {
  if (returning.value) return;
  if (!returnDate.value || !returnTime.value) return toast.error('تاریخ و ساعت برگشت را وارد کنید');
  const returnedAt = combineDateTime(returnDate.value, returnTime.value);
  if (!returnedAt || Date.parse(returnedAt) < Date.parse(combineDateTime(form.deliveryDate, form.deliveryTime))) {
    return toast.error('زمان برگشت نمی‌تواند قبل از زمان تحویل باشد');
  }
  const selectedItems = activeItems.value.filter((item) => returnEntryFor(item).returnQuantity > 0);
  if (!selectedItems.length) return toast.error('حداقل یک قلم را برای برگشت انتخاب کنید');
  for (const item of selectedItems) {
    const itemDeliveredAt = combineDateTime(item.deliveryDate, item.deliveryTime)
      || combineDateTime(form.deliveryDate, form.deliveryTime);
    if (Date.parse(returnedAt) < Date.parse(itemDeliveredAt)) {
      return toast.error(`زمان برگشت «${item.product_name_snapshot}» قبل از زمان تحویل آن است`);
    }
    const state = returnEntryFor(item);
    if (state.damagedQuantity > 0 && !state.damageNotes.trim()) {
      return toast.error(`شرح خسارت «${item.product_name_snapshot}» را وارد کنید`);
    }
  }
  if (hasUnsavedChanges.value) return toast.warning('ابتدا تغییرات لیست را با دکمه ذخیره تغییرات ثبت کنید');

  returning.value = true;
  const result = await draftStore.recordReturn(draftId.value, {
    returned_at: returnedAt,
    notes: null,
    items: selectedItems.map((item) => {
      const state = returnEntryFor(item);
      return {
        delivery_list_item_id: Number(item.id),
        healthy_quantity: state.returnQuantity - state.damagedQuantity,
        damaged_quantity: state.damagedQuantity,
        remaining_expected_return_at: null,
        damage_notes: state.damageNotes || null
      };
    })
  });
  returning.value = false;
  if (!result.success) return toast.error(result.message);
  showReturnConfirm.value = false;
  await hydrateDraft(result.data);
  emit('saved', result.data);
  toast.success(result.data.status === 'COMPLETED' ? 'برگشت کامل ثبت و لیست تکمیل شد' : 'برگشت اقلام و مانده‌ها ثبت شد');
}

function removeProduct(localKey) {
  const index = form.items.findIndex((item) => item.localKey === localKey);
  if (index < 0) return;
  const oldKey = form.items[index].localKey;
  delete rowSearchState[oldKey];
  form.items.splice(index, 1);
}

async function openFinalizeConfirm() {
  syncCustomerId();
  const validationMessage = validateForFinalization();
  if (validationMessage) return toast.error(validationMessage);
  if (!isDraft.value) {
    if (!hasUnsavedChanges.value) return;
    finalizing.value = true;
    const saved = await persistDraft();
    finalizing.value = false;
    if (!saved) return toast.error('ذخیره تغییرات لیست انجام نشد');
    toast.success('تغییرات لیست ذخیره شد');
    return;
  }
  if (!(await persistDraft())) return toast.error('ذخیره تغییرات پیش از ثبت تحویل انجام نشد');
  const refreshedFinancials = await refreshSelectedCustomerFinancial(form.customerId);
  if (!refreshedFinancials) return;
  showFinalizeConfirm.value = true;
}

async function confirmFinalize() {
  if (finalizing.value) return;
  finalizing.value = true;
  const result = await draftStore.finalizeDraft(draftId.value, currentVersion.value);
  finalizing.value = false;
  if (!result.success) return toast.error(result.message);
  showFinalizeConfirm.value = false;
  initialized.value = false;
  toast.success(`تحویل با شماره ${result.data.list_number} ثبت و پیش‌فاکتور ایجاد شد`);
  emit('finalized', result.data);
  router.replace(`/lists/${result.data.id}`);
}

function validateForFinalization() {
  if (!form.customerId) return 'مشتری را از فهرست انتخاب کنید یا ابتدا مشتری جدید بسازید';
  if (!form.deliveryDate || !form.deliveryTime) return 'تاریخ و ساعت تحویل الزامی است';
  if (!form.expectedReturnDate || !form.expectedReturnTime) return 'تاریخ و ساعت تقریبی برگشت الزامی است';
  if (!activeItems.value.length) return 'حداقل یک محصول به لیست اضافه کنید';
  const deliveredAt = Date.parse(combineDateTime(form.deliveryDate, form.deliveryTime));
  const expectedReturnAt = Date.parse(combineDateTime(form.expectedReturnDate, form.expectedReturnTime));
  if (expectedReturnAt < deliveredAt) return 'زمان تقریبی برگشت نمی‌تواند قبل از زمان تحویل باشد';
  return '';
}

function handleCustomerSaved(customer) {
  showCustomerModal.value = false;
  if (!customer) return;
  form.customerId = customer.id;
  form.customerName = customer.name;
  customerClearMode.value = false;
  customerInputDraft.value = '';
  customerSearchOpen.value = false;
  refreshSelectedCustomerFinancial(customer.id);
}

function combineDateTime(persianDate, time) {
  if (!persianDate) return null;
  const gregorianDate = toGregorianDate(persianDate);
  const normalizedTime = /^\d{2}:\d{2}$/.test(time || '') ? time : '00:00';
  return `${gregorianDate}T${normalizedTime}:00+03:30`;
}

function nextLocalKey() {
  localItemCounter += 1;
  return `draft-item-${localItemCounter}`;
}

function timeFromMinutes(value) {
  const minutes = Math.min(1439, Math.max(0, Math.round(Number(value) || 0)));
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString('fa-IR');
}

function formatCurrency(value) {
  return `${formatNumber(value)} تومان`;
}

function formatSavedTime(value) {
  const text = String(value || '');
  return text.length >= 16 ? text.slice(11, 16) : 'اکنون';
}

</script>

<style scoped>
.draft-workspace {
  --draft-green: #0f5f4c;
  --draft-green-dark: #0b493b;
  --draft-sage: #edf6f0;
  --draft-cream: #fffdf8;
  --draft-border: #ded7c8;
  background: var(--draft-cream);
  border-color: #e4dccd;
}

.draft-list-meta {
  grid-column: span 2;
  min-width: 0;
  height: 3.25rem;
  width: 100%;
}

.draft-list-meta--draft {
  grid-column: span 8;
  width: min(8.5rem, 100%);
}

.draft-information-grid {
  display: grid;
  grid-template-columns: repeat(24, minmax(0, 1fr));
  gap: .75rem;
  padding: 1rem 1.25rem;
  border-bottom: 1px solid #ebe4d7;
}

.draft-field {
  position: relative;
  grid-column: span 2;
  min-width: 0;
  height: 3.25rem;
  border: 1px solid var(--draft-border);
  border-radius: .7rem;
  background: #fff;
}

.draft-field--customer {
  z-index: 40;
  grid-column: span 3;
  height: auto;
  min-height: 3.25rem;
}

.draft-field--notes {
  grid-column: span 8;
}

.draft-field--row-one-customer {
  grid-column: span 8;
}

.draft-field--recipient {
  z-index: 35;
  grid-column: span 8;
}

.draft-field--recipient .draft-customer-control input {
  direction: rtl;
  text-align: right;
}

.draft-notes-area {
  grid-column: span 8;
  min-width: 0;
  width: 100%;
  height: 3.25rem;
}

.draft-notes-area .draft-field--notes {
  display: block;
  width: 100%;
  height: 100%;
}

.draft-field--row-one-date,
.draft-field--row-one-time,
.draft-field--row-two-date,
.draft-field--row-two-time {
  grid-column: span 4;
}

.draft-night-before.draft-night-before--compact {
  height: 3.25rem;
  width: 100%;
  justify-content: center;
  padding-inline: .75rem;
}

.draft-field--row-two-notes {
  grid-column: span 4;
}

.draft-field--readonly {
  display: flex;
  align-items: center;
  padding: 0 .9rem;
  color: #475569;
  font-size: .8rem;
  font-weight: 700;
  background: #faf8f2;
}

.draft-field--staff {
  grid-column: span 3;
  min-width: 0;
  color: #0f766e;
  background: #f7fbf9;
}

@media (min-width: 768px) and (max-width: 1279px) {
  .draft-information-grid {
    grid-template-columns: repeat(12, minmax(0, 1fr));
  }

  .draft-field--row-one-customer,
  .draft-field--recipient {
    grid-column: span 4;
  }

  .draft-field--row-one-date,
  .draft-field--row-one-time,
  .draft-field--row-two-date,
  .draft-field--row-two-time {
    grid-column: span 2;
  }

  .draft-list-meta {
    grid-column: span 4;
  }

  .draft-list-meta--draft {
    grid-column: span 4;
  }

  .draft-field--staff {
    grid-column: span 3;
  }

  .draft-notes-area {
    grid-column: span 4;
  }
}

.draft-field--staff>span:last-child {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.draft-field__label {
  position: absolute;
  z-index: 2;
  top: -.55rem;
  right: .75rem;
  padding-inline: .35rem;
  background: var(--draft-cream);
  color: #475569;
  font-size: .7rem;
  font-weight: 800;
  line-height: 1rem;
}

.draft-field__control,
.draft-field :deep(.draft-field__control),
.draft-customer-control input {
  width: 100%;
  height: 100%;
  border: 0 !important;
  border-radius: .65rem;
  background: transparent;
  padding: 0 .9rem;
  color: #1e293b;
  font-size: .82rem;
  outline: none;
  box-shadow: none !important;
}

.draft-field:focus-within {
  border-color: #4c8c79;
  box-shadow: 0 0 0 3px rgba(15, 95, 76, .08);
}

.draft-field>.draft-field__control,
.draft-field :deep(input.draft-field__control) {
  direction: ltr;
  text-align: center;
}

.draft-field--notes>.draft-field__control {
  direction: rtl;
  text-align: right;
}

.draft-customer-control {
  display: flex;
  min-height: 3.25rem;
  align-items: center;
}

.draft-customer-control input {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 3.25rem;
}

.draft-customer-selection {
  display: flex;
  min-width: 0;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: .25rem .4rem;
  padding: .35rem .8rem;
}

.draft-customer-control .draft-customer-selected-name {
  display: inline;
  width: auto;
  height: auto;
  margin: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  padding: 0;
  color: #1e293b;
  font-size: .82rem;
  font-weight: 800;
  line-height: 1.5;
  text-align: right;
  white-space: normal;
}

.draft-customer-referrer {
  border: 1px solid #d6e5dc;
  border-radius: .45rem;
  background: #f1f8f3;
  padding: .2rem .4rem;
  color: #64748b;
  font-size: .64rem;
  font-weight: 700;
  line-height: 1.4;
  white-space: normal;
}

.draft-customer-control button {
  display: grid;
  width: 2.25rem;
  height: 2.25rem;
  margin-left: .45rem;
  flex: 0 0 auto;
  place-items: center;
  border-radius: .55rem;
  background: var(--draft-sage);
  color: var(--draft-green);
  font-size: 1.25rem;
  font-weight: 900;
}

.draft-customer-control .draft-customer-profile-button {
  border: 1px solid #b9d5cc;
  background: #fff;
}

.draft-customer-control .draft-customer-clear-button {
  border: 1px solid #fecdd3;
  background: #fff5f6;
  color: #be4457;
}

.draft-customer-clear-button svg {
  width: 1rem;
  height: 1rem;
}

.draft-customer-profile-button svg {
  width: 1rem;
  height: 1rem;
}

.draft-customer-results {
  position: absolute;
  z-index: 80;
  top: calc(100% + .4rem);
  right: 0;
  width: 100%;
  max-height: 18rem;
  overflow-y: auto;
  border: 1px solid #d9d3c7;
  border-radius: .75rem;
  background: #fff;
  box-shadow: 0 18px 38px rgba(35, 48, 43, .2);
}

.draft-customer-results button {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: .75rem;
  padding: .75rem .85rem;
  border-bottom: 1px solid #eee9df;
  text-align: right;
}

.draft-customer-results button:last-child {
  border-bottom: 0;
}

.draft-customer-results button:hover,
.draft-customer-results .draft-customer-result--active {
  background: var(--draft-sage);
}

.draft-customer-results .draft-customer-result--active {
  box-shadow: inset -3px 0 0 var(--draft-green);
}

.draft-customer-result__identity {
  display: grid;
  min-width: 0;
  gap: .15rem;
  text-align: right;
}

.draft-customer-result__name {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  align-items: baseline;
  gap: .15rem .5rem;
}

.draft-customer-result__identity strong {
  overflow: hidden;
  color: #1e293b;
  font-size: .78rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.draft-customer-result__identity small {
  overflow: hidden;
  color: #7c6f57;
  font-size: .62rem;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.draft-customer-result__name small {
  color: #94a3b8;
  font-weight: 600;
}

.draft-customer-result__identity .draft-customer-result__debt {
  color: #be123c;
}

.draft-customer-result__phone {
  flex: 0 0 auto;
  color: #64748b;
  direction: ltr;
  font-size: .68rem;
  white-space: nowrap;
}

.draft-customer-result__meta {
  display: grid;
  flex: 0 0 auto;
  gap: .15rem;
  text-align: left;
}

.draft-customer-results__empty {
  padding: 1rem;
  color: #94a3b8;
  font-size: .72rem;
  text-align: center;
}

.draft-night-before {
  grid-column: span 4;
  display: flex;
  min-width: 0;
  min-height: 3rem;
  align-items: center;
  gap: .65rem;
  padding: .4rem .65rem;
  border: 1px solid var(--draft-border);
  border-radius: .7rem;
  background: #faf8f2;
  cursor: pointer;
}

.draft-night-before--active {
  border-color: #86b7a8;
  background: var(--draft-sage);
}

.draft-night-before>input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.draft-night-before__switch {
  display: flex;
  width: 2rem;
  height: 1.1rem;
  flex: 0 0 auto;
  align-items: center;
  padding: .15rem;
  border-radius: 999px;
  background: #cbd5e1;
  transition: background .2s;
}

.draft-night-before--compact .draft-night-before__switch {
  width: 1.65rem;
  height: .92rem;
  padding: .12rem;
}

.draft-night-before--compact .draft-night-before__switch span {
  width: .68rem;
  height: .68rem;
}

.draft-night-before--compact.draft-night-before--active .draft-night-before__switch span {
  transform: translateX(-.72rem);
}

.draft-night-before__switch span {
  width: .8rem;
  height: .8rem;
  border-radius: 999px;
  background: #fff;
  box-shadow: 0 1px 3px rgba(15, 23, 42, .2);
  transition: transform .2s;
}

.draft-night-before--active .draft-night-before__switch {
  background: var(--draft-green);
}

.draft-night-before--active .draft-night-before__switch span {
  transform: translateX(-.9rem);
}

.draft-night-before strong {
  display: block;
  color: #334155;
  font-size: .72rem;
}

.draft-row-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: .45rem;
}

.draft-row-actions>span:first-child {
  color: #64748b;
  font-size: .7rem;
  font-weight: 800;
}

.draft-row-actions>button {
  min-width: 2.6rem;
  height: 2rem;
  border: 1px solid #bcd7cc;
  border-radius: .5rem;
  background: #fff;
  color: var(--draft-green);
  font-size: .7rem;
  font-weight: 900;
}

.draft-row-actions>button:hover {
  background: var(--draft-sage);
}

.draft-register-return {
  min-width: 7.5rem;
  height: 2.35rem;
  border: 1px solid var(--draft-green);
  border-radius: .55rem;
  border-color: var(--draft-green);
  background: var(--draft-green);
  padding: 0 1rem;
  color: #fff;
  font-size: .75rem;
  font-weight: 900;
}

.draft-register-return:hover:not(:disabled) {
  background: var(--draft-green-dark);
}

.draft-register-return:disabled {
  cursor: not-allowed;
  opacity: .45;
}

.draft-add-rows-control {
  position: relative;
  z-index: 40;
  display: inline-flex;
  align-items: stretch;
  direction: rtl;
}

.draft-add-rows-control__main,
.draft-add-rows-control__toggle {
  display: inline-flex;
  height: 2.35rem;
  align-items: center;
  justify-content: center;
  border: 0;
  background: var(--draft-green);
  color: #fff;
  font-size: .75rem;
  font-weight: 900;
  transition: background .15s ease;
}

.draft-add-rows-control__main {
  gap: .45rem;
  border-radius: 0 .55rem .55rem 0;
  padding: 0 .85rem;
}

.draft-add-rows-control__toggle {
  width: 2.15rem;
  border-right: 1px solid rgba(255, 255, 255, .3);
  border-radius: .55rem 0 0 .55rem;
  background: #2f8d63;
}

.draft-add-rows-control__main:hover,
.draft-add-rows-control__toggle:hover {
  background: var(--draft-green-dark);
}

.draft-add-rows-control__main svg {
  width: 1.05rem;
}

.draft-add-rows-control__toggle svg {
  width: .95rem;
}

.draft-add-rows-menu {
  position: absolute;
  z-index: 150;
  top: calc(100% + .35rem);
  right: 0;
  width: 100%;
  min-width: 9.5rem;
  overflow: hidden;
  border: 1px solid #d9d3c7;
  border-radius: .6rem;
  background: #fff;
  box-shadow: 0 14px 30px rgba(35, 48, 43, .18);
}

.draft-add-rows-menu button {
  display: block;
  width: 100%;
  padding: .65rem .75rem;
  border-bottom: 1px solid #eee9df;
  color: #234238;
  font-size: .72rem;
  font-weight: 800;
  text-align: right;
}

.draft-add-rows-menu button:last-child {
  border-bottom: 0;
}

.draft-add-rows-menu button:hover,
.draft-add-rows-menu button:focus-visible {
  background: var(--draft-sage);
  outline: none;
}

.draft-table-wrap {
  position: relative;
  overflow: visible;
  padding: 1.25rem 1.25rem 0;
}

.draft-items-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
}

.draft-items-table th,
.draft-items-table td {
  height: 3.55rem;
  padding: .45rem .5rem;
  border-left: 1px solid #e7e1d6;
  border-bottom: 1px solid #e7e1d6;
  text-align: center;
  vertical-align: middle;
}

.draft-items-table th:first-child,
.draft-items-table td:first-child {
  border-right: 1px solid #e7e1d6;
}

.draft-items-table thead th {
  height: 2.75rem;
  border-top: 1px solid #e7e1d6;
  background: #f3f7f3;
  color: #365247;
  font-size: .7rem;
  font-weight: 900;
}

.draft-items-table thead th:first-child {
  border-top-right-radius: .65rem;
}

.draft-items-table thead th:last-child {
  border-top-left-radius: .65rem;
}

.draft-items-table th:nth-child(1) {
  width: 5%;
}

.draft-items-table th:nth-child(2) {
  width: 29%;
}

.draft-items-table th:nth-child(3) {
  width: 12%;
}

.draft-items-table th:nth-child(4) {
  width: 16%;
}

.draft-items-table th:nth-child(5) {
  width: 16%;
}

.draft-items-table th:nth-child(6) {
  width: 16%;
}

.draft-items-table th:nth-child(7) {
  width: 6%;
}

.unified-list-table {
  min-width: 0;
}

.unified-list-table th:nth-child(1) {
  width: 4%;
}

.unified-list-table th:nth-child(2) {
  width: 28%;
}

.unified-list-table th:nth-child(3) {
  width: 9%;
}

.unified-list-table th:nth-child(4) {
  width: 10%;
}

.unified-list-table th:nth-child(5) {
  width: 8%;
}

.unified-list-table th:nth-child(6) {
  width: 22%;
}

.unified-list-table th:nth-child(7) {
  width: 7%;
}

.unified-list-table th:nth-child(8) {
  width: 12%;
}

.draft-add-row td {
  position: relative;
  background: #f5f8f1;
  color: #64748b;
  font-size: .7rem;
}

.draft-add-row__number {
  display: inline-grid;
  width: 1.75rem;
  height: 1.75rem;
  place-items: center;
  border-radius: 999px;
  background: var(--draft-green);
  color: #fff;
  font-size: 1rem;
  font-weight: 900;
}

.draft-add-row__hint {
  color: #94a3b8 !important;
}

.draft-add-row__action {
  display: inline-block;
  color: var(--draft-green);
  font-size: .65rem;
  font-weight: 900;
  white-space: nowrap;
}

.draft-product-search-cell {
  position: relative;
  z-index: 1;
  overflow: visible;
  padding: 0 !important;
}

.draft-product-search-cell:focus-within {
  z-index: 100;
  background: #f5faf6 !important;
}

.draft-product-search {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 3.55rem;
}

.draft-product-search>input {
  width: 100%;
  height: 100%;
  min-height: 3.55rem;
  border: 0;
  border-radius: 0;
  background: transparent;
  padding: 0 2.25rem 0 2.3rem;
  color: #1e293b;
  font-size: .76rem;
  outline: none;
}

.draft-product-search>input:focus {
  box-shadow: none;
}

.draft-product-search__icon {
  position: absolute;
  z-index: 2;
  top: 50%;
  right: .7rem;
  width: 1.05rem;
  color: var(--draft-green);
  transform: translateY(-50%);
  pointer-events: none;
}

.draft-product-search kbd {
  position: absolute;
  z-index: 2;
  top: .58rem;
  left: .55rem;
  min-width: 1.45rem;
  border: 1px solid #d8d3c8;
  border-radius: .35rem;
  background: #f6f3eb;
  padding: .12rem .3rem;
  color: #64748b;
  font-size: .65rem;
}

.draft-product-results {
  position: absolute;
  z-index: 110;
  top: 100%;
  right: 0;
  width: 100%;
  min-width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  max-height: 18rem;
  overflow-x: hidden;
  overflow-y: auto;
  border: 1px solid #d9d3c7;
  border-radius: 0 0 .7rem .7rem;
  background: #fff;
  box-shadow: 0 18px 40px rgba(35, 48, 43, .18);
}

.draft-product-result {
  display: grid;
  width: 100%;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: .75rem;
  padding: .7rem .8rem;
  border-bottom: 1px solid #eee9df;
  text-align: right;
  transition: background .15s;
}

.draft-product-result:last-child {
  border-bottom: 0;
}

.draft-product-result:hover {
  background: var(--draft-sage);
}

.draft-product-result--active {
  background: var(--draft-sage);
  box-shadow: inset -3px 0 0 var(--draft-green);
}

.draft-product-result span {
  overflow: hidden;
  color: #64748b;
  font-size: .7rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.draft-product-result__name {
  color: #1e293b !important;
  font-size: .76rem !important;
  font-weight: 900;
}

.draft-product-result strong {
  color: var(--draft-green);
  font-size: .72rem;
  white-space: nowrap;
}

.draft-product-results__empty {
  padding: 1rem;
  color: #94a3b8;
  font-size: .75rem;
  text-align: center;
}

.draft-item-row td {
  background: #fff;
  color: #334155;
  font-size: .75rem;
}

.draft-item-row:nth-child(odd) td {
  background: #fffdfa;
}

.draft-item-row--empty td {
  background: #fbfcf8 !important;
}

.draft-item-row--empty .draft-table-input,
.draft-item-row--empty .draft-stepper {
  opacity: .55;
}

.draft-table-input:disabled,
.draft-stepper button:disabled,
.draft-stepper input:disabled {
  cursor: not-allowed;
}

.draft-row-number {
  color: #64748b !important;
  font-weight: 800;
}

.draft-product-name {
  text-align: right !important;
  font-weight: 900;
}

.draft-product-category {
  color: #64748b !important;
}

.draft-stepper {
  display: grid;
  height: 2.25rem;
  grid-template-columns: 1.8rem minmax(2rem, 1fr) 1.8rem;
  overflow: hidden;
  border: 1px solid #dcd7cc;
  border-radius: .5rem;
  background: #fff;
}

.draft-stepper button {
  color: var(--draft-green);
  font-size: 1rem;
  font-weight: 900;
}

.draft-stepper input {
  min-width: 0;
  border-inline: 1px solid #e7e1d6;
  text-align: center;
  outline: none;
}

.draft-stepper--compact {
  width: min(100%, 5.75rem);
  height: 2rem;
  margin-inline: auto;
  grid-template-columns: 1.5rem minmax(1.65rem, 1fr) 1.5rem;
  border-radius: 999px;
}

.draft-stepper--compact button {
  font-size: .85rem;
}

.draft-stepper--compact input {
  appearance: textfield;
  background: rgba(255, 255, 255, .82);
  font-size: .76rem;
  font-weight: 900;
}

.draft-stepper--compact input::-webkit-inner-spin-button,
.draft-stepper--compact input::-webkit-outer-spin-button {
  margin: 0;
  appearance: none;
}

.draft-stepper--compact button {
  transition: background-color .15s ease, color .15s ease;
}

.draft-stepper--delivered {
  border-color: #b7d9cc;
  background: #edf8f3;
}

.draft-stepper--delivered button {
  color: #087255;
}

.draft-stepper--delivered button:not(:disabled):hover {
  background: #d8f0e6;
}

.draft-stepper--returned {
  border-color: #f1cca2;
  background: #fff7e8;
}

.draft-stepper--returned button {
  color: #b45309;
}

.draft-stepper--returned button:not(:disabled):hover {
  background: #ffebc7;
}

.quantity-cell {
  padding-inline: .3rem !important;
}

.quantity-heading {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .35rem;
  white-space: nowrap;
}

.quantity-heading::before {
  width: .42rem;
  height: .42rem;
  flex: 0 0 auto;
  border-radius: 999px;
  content: '';
}

.quantity-heading--delivered {
  color: #087255;
}

.quantity-heading--delivered::before {
  background: #21a179;
  box-shadow: 0 0 0 3px #dff3eb;
}

.quantity-heading--returned {
  color: #a4510a;
}

.quantity-heading--returned::before {
  background: #e59435;
  box-shadow: 0 0 0 3px #fff0d8;
}

.unified-return-row--selected td {
  background: #f2f9f5 !important;
}

.return-check {
  display: inline-grid;
  cursor: pointer;
  place-items: center;
}

.return-check input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.return-check span {
  display: grid;
  width: 2rem;
  height: 2rem;
  place-items: center;
  border: 1px solid #cfd8d3;
  border-radius: .58rem;
  background: #fff;
  color: transparent;
  font-size: .9rem;
  font-weight: 900;
  transition: .15s ease;
}

.return-check--active span,
.return-check--done span {
  border-color: #8cc5ae;
  background: var(--draft-green);
  color: #fff;
}

.return-check--done {
  cursor: default;
  opacity: .65;
}

.return-stat {
  display: inline-grid;
  min-width: 2rem;
  height: 1.75rem;
  place-items: center;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;
  font-size: .75rem;
}

.return-stat--returned {
  background: #e8f7ef;
  color: #087255;
}

.return-stat--remaining {
  background: #fff3dd;
  color: #b45309;
}

.return-stat--complete {
  background: #e8f7ef;
  color: #087255;
}

.draft-row-operations {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: .35rem;
}

.damage-action-button {
  position: relative;
  display: inline-grid;
  width: 2.15rem;
  height: 2.15rem;
  place-items: center;
  border: 1px solid #f3c7b9;
  border-radius: .55rem;
  background: #fff7ed;
  padding: 0;
  color: #c2410c;
}

.damage-action-button svg {
  width: 1rem;
}

.damage-action-button--active {
  border-color: #fb7185;
  background: #fff1f2;
  color: #be123c;
}

.damage-action-button:disabled {
  cursor: not-allowed;
  opacity: .4;
}

.item-schedule-button {
  position: relative;
  display: inline-grid;
  width: 2.15rem;
  height: 2.15rem;
  place-items: center;
  border: 1px solid #bfdbfe;
  border-radius: .55rem;
  background: #eff6ff;
  color: #2563eb;
}

.item-schedule-button svg {
  width: 1rem;
}

.item-schedule-button:hover:not(:disabled) {
  background: #dbeafe;
}

.item-schedule-button--custom {
  border-color: #e6ad63;
  background: #fff7e7;
  color: #a45b0a;
}

.item-schedule-button--custom::after {
  content: '!';
  position: absolute;
  top: -.42rem;
  left: -.42rem;
  display: grid;
  width: 1rem;
  height: 1rem;
  place-items: center;
  border: 2px solid #fff;
  border-radius: 50%;
  background: #b45309;
  color: #fff;
  font-size: .65rem;
  font-weight: 900;
}

.item-schedule-button:disabled {
  cursor: not-allowed;
  opacity: .35;
}

.damage-action-button__badge {
  position: absolute;
  top: -.38rem;
  left: -.38rem;
  display: grid;
  min-width: 1.05rem;
  height: 1.05rem;
  place-items: center;
  border: 2px solid #fff;
  border-radius: 999px;
  background: #e11d48;
  padding: 0 .2rem;
  color: #fff;
  font-size: .55rem;
  font-weight: 900;
}

.return-history-panel {
  margin: 0 1rem 1rem;
  border: 1px solid #dbe7e1;
  border-radius: .8rem;
  background: #f8fbf9;
  padding: .85rem;
}

.return-history-panel__heading>div {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: .4rem .75rem;
}

.return-history-panel__heading strong {
  color: #24483a;
  font-size: .82rem;
}

.return-history-panel__heading span {
  color: #718078;
  font-size: .68rem;
}

.return-event-card {
  margin-top: .65rem;
  overflow: hidden;
  border: 1px solid #e2e8e5;
  border-radius: .65rem;
  background: #fff;
}

.return-event-card>header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .75rem;
  padding: .65rem .75rem;
  border-bottom: 1px solid #edf1ef;
}

.return-event-card>header>div {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: .35rem .75rem;
}

.return-event-card>header strong {
  color: #1e3d32;
  font-size: .76rem;
}

.return-event-card>header span {
  color: #718078;
  font-size: .65rem;
}

.return-event-edit {
  border: 1px solid #b9d8ca;
  border-radius: .5rem;
  background: #edf8f3;
  padding: .35rem .65rem;
  color: #087255;
  font-size: .68rem;
  font-weight: 900;
  white-space: nowrap;
}

.return-event-edit:hover:not(:disabled) {
  background: #d9f0e6;
}

.return-event-edit:disabled {
  cursor: not-allowed;
  border-color: #e2e8f0;
  background: #f8fafc;
  color: #94a3b8;
}

.return-event-card__items {
  display: flex;
  flex-wrap: wrap;
  gap: .4rem;
  padding: .65rem .75rem;
}

.return-event-card__items>span {
  display: inline-flex;
  align-items: center;
  gap: .3rem;
  border-radius: 999px;
  background: #f1f5f9;
  padding: .28rem .55rem;
  color: #475569;
  font-size: .65rem;
}

.return-event-card__items b {
  color: #334155;
}

.return-event-card__items small {
  color: #be123c;
  font-weight: 900;
}

.return-event-card__items .return-event-item--damaged {
  background: #fff1f2;
  color: #9f1239;
}

.return-event-editor {
  display: grid;
  min-width: 0;
  gap: 1.25rem;
}

.return-event-editor>* {
  min-width: 0;
}

.return-edit-section {
  display: grid;
  min-width: 0;
  gap: 1rem;
  border: 1px solid #dbe5e1;
  border-radius: .7rem;
  background: #f8fbf9;
  padding: 1rem;
}

.return-edit-section__heading {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  align-items: baseline;
  gap: .25rem .75rem;
}

.return-edit-section__heading strong {
  color: #1e293b;
  font-size: .85rem;
}

.return-edit-section__heading span {
  color: #64748b;
  font-size: .72rem;
  line-height: 1.7;
}

.return-edit-datetime {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: .75rem;
}

.return-edit-field,
.return-edit-notes {
  display: grid;
  min-width: 0;
  gap: .4rem;
  color: #475569;
  font-size: .75rem;
  font-weight: 800;
}

.return-edit-field :deep(.jalali-picker),
.return-edit-field :deep(.time-picker-24) {
  min-width: 0;
  width: 100%;
}

.return-edit-field :deep(.return-edit-control),
.return-edit-notes textarea {
  width: 100%;
  min-width: 0;
  height: 2.75rem;
  border: 1px solid #cbd5e1;
  border-radius: .5rem;
  background: #fff;
  padding: 0 .75rem;
  color: #1e293b;
  font-size: .85rem;
  font-weight: 600;
}

.return-edit-notes textarea {
  height: auto;
  min-height: 5.5rem;
  padding: .7rem .75rem;
  resize: vertical;
}

.invoiced-return-notice {
  border: 1px solid #fde68a;
  border-radius: .65rem;
  background: #fffbeb;
  padding: .7rem .8rem;
  color: #92400e;
  font-size: .72rem;
  line-height: 1.8;
}

.return-health-row {
  display: grid;
  min-width: 0;
  gap: .85rem;
  border: 1px solid #e2e8f0;
  border-radius: .7rem;
  background: #f8fafc;
  padding: 1rem;
}

.return-health-row--single {
  border-color: #fed7aa;
  background: #fffaf3;
  box-shadow: 0 0 0 3px rgba(251, 146, 60, .1);
}

.return-health-row__fields {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(0, 8rem) minmax(0, 6rem) minmax(0, 1fr);
  align-items: end;
  gap: .75rem;
}

.return-health-row--single .return-health-row__fields {
  grid-template-columns: minmax(0, 8rem) minmax(0, 1fr);
}

.return-health-row label {
  display: grid;
  min-width: 0;
  gap: .3rem;
  color: #64748b;
  font-size: .68rem;
  font-weight: 800;
}

.return-health-row input {
  width: 100%;
  height: 2.35rem;
  border: 1px solid #cbd5e1;
  border-radius: .5rem;
  background: #fff;
  padding: 0 .55rem;
  outline: none;
}

.return-health-row input:focus {
  border-color: #21a179;
  box-shadow: 0 0 0 3px rgba(33, 161, 121, .12);
}

.return-health-row input:disabled {
  background: #f1f5f9;
  color: #94a3b8;
}

.return-health-row__title {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  align-items: baseline;
  gap: .25rem .65rem;
}

.return-health-row__title strong {
  color: #1e293b;
  font-size: .85rem;
  overflow-wrap: anywhere;
}

.return-health-row__title span {
  color: #64748b;
  font-size: .65rem;
}

.return-health-row__healthy {
  display: grid;
  min-width: 0;
  height: 2.35rem;
  place-items: center;
  border-radius: .5rem;
  background: #e8f7ef;
  color: #087255;
  font-size: .65rem;
}

.return-health-row__healthy strong {
  font-size: .8rem;
}

@media (max-width: 767px) {
  .return-edit-datetime {
    grid-template-columns: minmax(0, 1fr);
  }

  .return-health-row__fields,
  .return-health-row--single .return-health-row__fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .return-health-row__notes {
    grid-column: 1 / -1;
  }
}

.return-confirm-form,
.damage-dialog-form {
  --draft-green: #0f5f4c;
  --draft-cream: #fffdf8;
  --draft-border: #ded7c8;
}

.return-confirm-form {
  display: grid;
  gap: 1rem;
}

.return-confirm-form>p {
  color: #475569;
  font-size: .78rem;
  line-height: 1.8;
}

.return-confirm-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: .75rem;
  padding-top: .35rem;
}

.return-confirm-fields .draft-field {
  grid-column: auto;
  width: 100%;
}

.damage-dialog-form {
  display: grid;
  gap: 1rem;
}

.damage-history {
  display: grid;
  gap: .55rem;
  border: 1px solid #f4d1c4;
  border-radius: .7rem;
  background: #fff8f4;
  padding: .75rem;
}

.damage-history>strong {
  color: #9a3412;
  font-size: .75rem;
}

.damage-history__item {
  border-top: 1px solid #f5ddd4;
  padding-top: .55rem;
}

.damage-history__item:first-of-type {
  border-top: 0;
  padding-top: 0;
}

.damage-history__item>div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .75rem;
}

.damage-history__item b {
  color: #be123c;
  font-size: .72rem;
}

.damage-history__item span {
  color: #64748b;
  font-size: .66rem;
}

.damage-history__item p {
  margin-top: .3rem;
  color: #475569;
  font-size: .72rem;
  line-height: 1.7;
}

.damage-dialog-hint {
  color: #64748b;
  font-size: .68rem;
  line-height: 1.7;
}

.damage-dialog-form label {
  display: grid;
  gap: .4rem;
  color: #475569;
  font-size: .72rem;
  font-weight: 800;
}

.damage-dialog-form input,
.damage-dialog-form textarea {
  width: 100%;
  border: 1px solid #ded7c8;
  border-radius: .65rem;
  background: #fff;
  padding: .7rem .8rem;
  color: #1e293b;
  font-size: .78rem;
  outline: none;
}

.damage-dialog-form input {
  height: 2.8rem;
  text-align: center;
}

.damage-dialog-form textarea {
  resize: vertical;
}

.damage-dialog-form input:focus,
.damage-dialog-form textarea:focus {
  border-color: var(--draft-green);
  box-shadow: 0 0 0 3px rgba(15, 95, 76, .08);
}

.draft-table-input {
  width: 100%;
  height: 2.25rem;
  min-width: 0;
  border: 1px solid #dcd7cc;
  border-radius: .5rem;
  background: #fff;
  padding: 0 .55rem;
  color: #334155;
  font-size: .72rem;
  outline: none;
}

.draft-table-input:focus {
  border-color: #6f9e8f;
  box-shadow: 0 0 0 2px rgba(15, 95, 76, .07);
}

.draft-price-input {
  text-align: center;
}

.draft-line-total {
  color: var(--draft-green) !important;
  font-weight: 900;
}

.draft-delete-button {
  display: inline-grid;
  width: 2.15rem;
  height: 2.15rem;
  place-items: center;
  border: 1px solid #fecdd3;
  border-radius: .55rem;
  background: #fff1f2;
  color: #e11d48;
}

.draft-delete-button svg {
  width: 1rem;
}

.draft-delete-button:disabled {
  cursor: not-allowed;
  opacity: .4;
}

.draft-empty-row td {
  height: 4.5rem;
  color: #94a3b8;
  font-size: .75rem;
  text-align: center;
}

.draft-table-footer {
  display: flex;
  min-height: 4.75rem;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-top: 1.25rem;
  border-top: 1px solid #e5dfd3;
  background: #faf8f2;
  padding: .75rem 1.25rem;
}

.draft-table-footer .draft-add-rows-menu {
  top: auto;
  bottom: calc(100% + .35rem);
}

.draft-table-footer__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: .55rem;
}

.draft-summary-group {
  display: flex;
  align-items: stretch;
  gap: .55rem;
}

.draft-price-summary {
  display: flex;
  align-items: stretch;
  overflow: hidden;
  border: 1px solid #ddd5c7;
  border-radius: .7rem;
  background: #fff;
}

.draft-estimated-price {
  display: flex;
  flex: 1 1 11rem;
  min-width: 11rem;
  flex-direction: column;
  align-items: flex-start;
  gap: .25rem;
  padding: .55rem .85rem;
}

.draft-estimated-price+.draft-estimated-price {
  border-right: 1px solid #e5dfd3;
}

.draft-return-date-card {
  display: flex;
  min-width: 11rem;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: .25rem;
  padding: .55rem .85rem;
  border: 1px solid #ddd5c7;
  border-radius: .7rem;
  background: #fff;
}

.draft-return-date-card span {
  color: #64748b;
  font-size: .7rem;
  font-weight: 800;
}

.draft-return-date-card strong {
  color: #334155;
  font-size: .95rem;
  font-weight: 900;
  direction: rtl;
  unicode-bidi: isolate;
  white-space: nowrap;
}

.list-status-pill {
  display: inline-flex;
  min-height: 2.4rem;
  align-items: center;
  padding: .4rem .8rem;
  border: 1px solid #d6e8df;
  border-radius: .7rem;
  background: #f3faf6;
  color: #285643;
  font-size: .78rem;
  font-weight: 850;
  white-space: nowrap;
}

.draft-estimated-price span {
  color: #64748b;
  font-size: .7rem;
  font-weight: 800;
}

.draft-estimated-price strong {
  color: #334155;
  font-size: .95rem;
  font-weight: 900;
}

.draft-estimated-price--total {
  background: var(--draft-sage);
}

.draft-estimated-price--total strong {
  color: var(--draft-green);
  font-size: 1.05rem;
}

@media (max-width: 767px) {
  .draft-information-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    padding: 1rem;
  }

  .draft-field--row-one-customer,
  .draft-field--recipient,
  .draft-field--staff,
  .draft-list-meta,
  .draft-notes-area,
  .draft-field--row-two-notes {
    grid-column: span 2;
  }

  .draft-list-meta--draft {
    width: 100%;
  }

  .draft-field--row-one-date,
  .draft-field--row-one-time,
  .draft-field--row-two-date,
  .draft-field--row-two-time {
    grid-column: span 1;
  }

  .draft-table-wrap {
    padding: .5rem .35rem 0;
    overflow: visible;
  }

  .unified-list-table {
    min-width: 0;
  }

  .draft-table-footer {
    align-items: stretch;
    flex-direction: column-reverse;
  }

  .draft-table-footer__actions {
    justify-content: center;
  }

  .draft-price-summary {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .draft-summary-group {
    flex-wrap: wrap;
  }

  .draft-estimated-price {
    min-width: 0;
  }

  .draft-estimated-price {
    align-items: center;
  }
}

.return-all-check {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .4rem;
  white-space: nowrap;
  cursor: pointer;
}

.return-all-check input {
  width: 1rem;
  height: 1rem;
  accent-color: #087c62;
  cursor: pointer;
}

</style>
