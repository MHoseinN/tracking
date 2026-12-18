<template>
  <div class="app-shell app-shell--top-nav">
    <header class="top-nav">
      <button v-if="menuOpen" class="top-nav__backdrop" type="button" aria-label="بستن فهرست" @click="menuOpen = false" />

      <div class="top-nav__inner">
        <button class="top-nav__brand" type="button" @click="navigateTo('/home')">
          <span class="top-nav__brand-mark" aria-hidden="true">ا</span>
          <span>موسسه الهدی</span>
        </button>

        <nav class="top-nav__links" aria-label="بخش‌های اصلی">
          <button v-for="item in primaryNavigation" :key="item.to" type="button" class="top-nav__link"
            :class="{ 'top-nav__link--active': isActive(item.to) }"
            :aria-current="isActive(item.to) ? 'page' : undefined" @click="navigateTo(item.to)">
            {{ item.label }}
          </button>
        </nav>

        <div class="top-nav__tools">
          <div class="top-nav__search"><GlobalSearch /></div>
          <button type="button" class="top-nav__menu-trigger" :aria-expanded="menuOpen"
            aria-controls="top-nav-menu" @click="menuOpen = !menuOpen">
            <svg class="top-nav__menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
            <span>بیشتر</span>
          </button>
          <button class="top-nav__account" type="button" @click="navigateTo('/profile')">
            {{ displayName }}
          </button>
        </div>
      </div>

      <div v-if="menuOpen" id="top-nav-menu" class="top-nav__menu" role="menu" aria-label="بخش‌های بیشتر">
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
  { label: 'آمار', to: '/statistics' },
  { label: 'لیست‌ها', to: '/lists' },
  { label: 'مشتریان', to: '/users' },
  { label: 'محصولات', to: '/products' }
];

const additionalNavigation = computed(() => [
  { label: 'حساب‌های قدیمی', to: '/accounts' },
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

watch(() => route.fullPath, () => { menuOpen.value = false; });
</script>
