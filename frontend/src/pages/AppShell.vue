<template>
  <div class="app-shell app-shell--top-nav">
    <header class="top-nav" @keydown.esc="closeMenus">
      <button v-if="menuOpen || accountMenuOpen" class="top-nav__backdrop" type="button"
        aria-label="بستن فهرست" @click="closeMenus" />

      <div class="top-nav__inner">
        <button class="top-nav__brand" type="button" aria-label="خانه" @click="navigateTo('/home')">
          <img class="top-nav__brand-image" src="/brand-logo.png" alt="لوگوی موسسه الهدی" />
        </button>

        <nav class="top-nav__links" aria-label="بخش‌های اصلی">
          <button v-for="item in primaryNavigation" :key="item.to" type="button" class="top-nav__link"
            :class="{ 'top-nav__link--active': isActive(item.to) }"
            :aria-current="isActive(item.to) ? 'page' : undefined" @click="navigateTo(item.to)">
            {{ item.label }}
          </button>
        </nav>

        <div class="top-nav__services" @pointerenter="onServicesPointerEnter"
          @pointerleave="onServicesPointerLeave" @focusout="onServicesFocusOut">
          <button type="button" class="top-nav__menu-trigger"
            :class="{ 'top-nav__menu-trigger--active': isServicesActive }" :aria-expanded="menuOpen"
            aria-controls="top-nav-menu" aria-haspopup="menu" @click="menuOpen = !menuOpen">
            <span>خدمات</span>
            <svg class="top-nav__menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          <div v-if="menuOpen" id="top-nav-menu" class="top-nav__menu" role="menu" aria-label="خدمات">
            <button v-for="item in primaryNavigation" :key="'mobile-' + item.to" type="button"
              class="top-nav__menu-item top-nav__menu-item--mobile" role="menuitem"
              :aria-current="isActive(item.to) ? 'page' : undefined" @click="navigateTo(item.to)">
              {{ item.label }}
            </button>
            <button v-for="item in additionalNavigation" :key="item.to" type="button"
              class="top-nav__menu-item" role="menuitem"
              :aria-current="route.path === item.to ? 'page' : undefined" @click="navigateTo(item.to)">
              {{ item.label }}
            </button>
          </div>
        </div>

        <div class="top-nav__tools">
          <div class="top-nav__search"><GlobalSearch /></div>
          <div class="top-nav__account-wrap" @focusout="onAccountFocusOut">
            <button class="top-nav__account" type="button" :aria-expanded="accountMenuOpen"
              aria-controls="top-nav-account-menu" aria-haspopup="menu" @click="toggleAccountMenu">
              <span class="top-nav__account-name">{{ displayName }}</span>
              <svg class="top-nav__account-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                <circle cx="12" cy="8" r="3.5" stroke-width="1.8" />
                <path d="M5 20a7 7 0 0 1 14 0" stroke-linecap="round" stroke-width="1.8" />
              </svg>
            </button>
            <div v-if="accountMenuOpen" id="top-nav-account-menu" class="top-nav__account-menu" role="menu" aria-label="حساب کاربری">
              <button type="button" role="menuitem" @click="navigateTo('/profile')">پروفایل من</button>
              <button type="button" class="top-nav__account-logout" role="menuitem" @click="handleLogout">خروج از حساب</button>
            </div>
          </div>
        </div>
      </div>
    </header>

    <main class="app-shell__main scrollbar-hide">
      <div class="app-shell__content">
        <slot />
      </div>
    </main>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import GlobalSearch from '../components/GlobalSearch.vue';
import { useAuthStore } from '../stores/authStore';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const menuOpen = ref(false);
const accountMenuOpen = ref(false);

const primaryNavigation = [
  { label: 'خانه', to: '/home' },
  { label: 'لیست‌ها', to: '/lists' },
  { label: 'مشتریان', to: '/users' },
  { label: 'محصولات', to: '/products' }
];

const additionalNavigation = computed(() => [
  { label: 'تاریخچه عملیات', to: '/activity', roles: ['MANAGER'] },
  { label: 'گزارش محصولات', to: '/reports/products' },
  { label: 'گزارش مالی روزانه', to: '/reports/daily-finance' },
  { label: 'اموال خسارتی', to: '/damaged-assets', roles: ['MANAGER', 'ADMIN'] },
  { label: 'تعمیرکننده‌ها', to: '/damaged-assets/repairers', roles: ['MANAGER', 'ADMIN'] },
  { label: 'مدیریت محصولات', to: '/products/manage' },
  { label: 'ادمین‌ها', to: '/admins', roles: ['MANAGER'] },
  { label: 'تنظیمات', to: '/settings', roles: ['MANAGER'] }
].filter((item) => !item.roles || item.roles.includes(authStore.user?.role)));
const isServicesActive = computed(() => additionalNavigation.value.some((item) =>
  route.path === item.to || route.path.startsWith(item.to + '/')));

const displayName = computed(() => authStore.user?.display_name
  || [authStore.user?.first_name, authStore.user?.last_name].filter(Boolean).join(' ')
  || authStore.user?.username
  || 'حساب کاربری');

function isActive(path) {
  if (path === '/home') return route.path === path;
  return route.path === path || route.path.startsWith(path + '/');
}

function navigateTo(path) {
  closeMenus();
  if (route.path !== path) router.push(path);
}

function handleLogout() {
  closeMenus();
  authStore.logout();
  router.replace({ name: 'Login' });
}

function closeMenus() {
  menuOpen.value = false;
  accountMenuOpen.value = false;
}

function toggleAccountMenu() {
  menuOpen.value = false;
  accountMenuOpen.value = !accountMenuOpen.value;
}

function onAccountFocusOut(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) accountMenuOpen.value = false;
}

function onServicesPointerEnter(event) {
  if (event.pointerType === 'mouse') {
    accountMenuOpen.value = false;
    menuOpen.value = true;
  }
}

function onServicesPointerLeave(event) {
  if (event.pointerType === 'mouse') menuOpen.value = false;
}

function onServicesFocusOut(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) menuOpen.value = false;
}

watch(() => route.fullPath, closeMenus);
</script>
