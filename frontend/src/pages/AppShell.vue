<template>
  <div class="app-shell app-shell--top-nav">
    <header class="top-nav">
      <button v-if="menuOpen" class="top-nav__backdrop" type="button" aria-label="بستن فهرست" @click="menuOpen = false" />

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
          <button type="button" class="top-nav__menu-trigger" :aria-expanded="menuOpen"
            aria-controls="top-nav-menu" aria-haspopup="menu" @click="menuOpen = true">
            <svg class="top-nav__menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
            <span>خدمات</span>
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
            <button type="button" class="top-nav__menu-item top-nav__menu-item--logout" role="menuitem"
              @click="handleLogout">خروج از حساب</button>
          </div>
        </div>

        <div class="top-nav__tools">
          <div class="top-nav__search"><GlobalSearch /></div>
          <button class="top-nav__account" type="button" @click="navigateTo('/profile')">
            <svg class="top-nav__account-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
              <circle cx="12" cy="8" r="3.5" stroke-width="1.8" />
              <path d="M5 20a7 7 0 0 1 14 0" stroke-linecap="round" stroke-width="1.8" />
            </svg>
            {{ displayName }}
          </button>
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

const primaryNavigation = [
  { label: 'خانه', to: '/home' },
  { label: 'لیست‌ها', to: '/lists' },
  { label: 'مشتریان', to: '/users' },
  { label: 'محصولات', to: '/products' }
];

const additionalNavigation = computed(() => [
  { label: 'اموال خسارتی', to: '/damaged-assets', roles: ['MANAGER', 'ADMIN'] },
  { label: 'تعمیرکننده‌ها', to: '/damaged-assets/repairers', roles: ['MANAGER', 'ADMIN'] },
  { label: 'مدیریت محصولات', to: '/products/manage' },
  { label: 'ادمین‌ها', to: '/admins', roles: ['MANAGER'] },
  { label: 'تنظیمات', to: '/settings', roles: ['MANAGER'] },
  { label: 'پروفایل من', to: '/profile' }
].filter((item) => !item.roles || item.roles.includes(authStore.user?.role)));

const displayName = computed(() => authStore.user?.display_name
  || [authStore.user?.first_name, authStore.user?.last_name].filter(Boolean).join(' ')
  || authStore.user?.username
  || 'حساب کاربری');

function isActive(path) {
  if (path === '/home') return route.path === path;
  return route.path === path || route.path.startsWith(path + '/');
}

function navigateTo(path) {
  menuOpen.value = false;
  if (route.path !== path) router.push(path);
}

function handleLogout() {
  menuOpen.value = false;
  authStore.logout();
  router.replace({ name: 'Login' });
}

function onServicesPointerEnter(event) {
  if (event.pointerType === 'mouse') menuOpen.value = true;
}

function onServicesPointerLeave(event) {
  if (event.pointerType === 'mouse') menuOpen.value = false;
}

function onServicesFocusOut(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) menuOpen.value = false;
}

watch(() => route.fullPath, () => { menuOpen.value = false; });
</script>
