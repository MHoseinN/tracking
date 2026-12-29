import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from './stores/authStore';
import { usePermissions } from './composables/usePermissions';
import Login from './pages/Login.vue';

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: Login,
    meta: { requiresAuth: false }
  },
  {
    path: '/home',
    name: 'Home',
    component: () => import('./components/dashboard/HomeRoute.vue'),
    meta: {
      requiresAuth: true,
      title: 'خانه',
    }
  },
  {
    path: '/reports/products',
    name: 'ProductReport',
    component: () => import('./components/dashboard/ProductReportRoute.vue'),
    meta: { requiresAuth: true, title: 'گزارش محصولات' }
  },
  {
    path: '/reports/daily-finance',
    name: 'DailyFinance',
    component: () => import('./components/dashboard/DailyFinanceRoute.vue'),
    meta: { requiresAuth: true, title: 'گزارش مالی روزانه' }
  },
  {
    path: '/activity', name: 'Activity',
    component: () => import('./components/admins/ActivityRoute.vue'),
    meta: { requiresAuth: true, roles: ['MANAGER'], title: 'تاریخچه عملیات' }
  },
  {
    path: '/customer/:id',
    name: 'CustomerDetail',
    component: () => import('./components/customers/CustomerDetailRoute.vue'),
    meta: {
      requiresAuth: true,
      title: 'جزئیات مشتری',
    },
    props: true
  },
  {
    path: '/users',
    name: 'UsersManagement',
    component: () => import('./components/users/UsersManagementRoute.vue'),
    meta: {
      requiresAuth: true,
      title: 'مشتریان',
    }
  },
  {
    path: '/products',
    name: 'ProductsCatalog',
    component: () => import('./components/products/ProductsCatalogRoute.vue'),
    meta: {
      requiresAuth: true,
      title: 'محصولات',
    }
  },
  {
    path: '/products/manage',
    name: 'ProductsManagement',
    component: () => import('./components/products/ProductsManagementRoute.vue'),
    meta: {
      requiresAuth: true,
      title: 'مدیریت محصولات',
    }
  },
  {
    path: '/profile',
    name: 'Profile',
    component: () => import('./components/profile/ProfileRoute.vue'),
    meta: {
      requiresAuth: true,
      title: 'پروفایل من',
    }
  },
  {
    path: '/damaged-assets',
    name: 'DamagedAssets',
    component: () => import('./components/damaged-assets/DamagedAssetsRoute.vue'),
    meta: { requiresAuth: true, roles: ['MANAGER', 'ADMIN'], title: 'اموال خسارتی' }
  },
  {
    path: '/damaged-assets/repairers',
    name: 'Repairers',
    component: () => import('./components/damaged-assets/RepairersRoute.vue'),
    meta: { requiresAuth: true, roles: ['MANAGER', 'ADMIN'], title: 'تعمیرکننده‌ها و پرداخت‌ها' }
  },
  {
    path: '/lists',
    name: 'DeliveryListDrafts',
    component: () => import('./components/delivery-lists/DeliveryListDraftsRoute.vue'),
    meta: {
      requiresAuth: true,
      title: ' لیست‌ها',
    }
  },
  {
    path: '/lists/:id/edit',
    name: 'DeliveryListDraftEditor',
    component: () => import('./components/delivery-lists/DeliveryListDraftEditorRoute.vue'),
    meta: {
      requiresAuth: true,
      title: 'ایجاد و ویرایش لیست',
    }
  },
  {
    path: '/lists/:id',
    name: 'DeliveryListDetail',
    component: () => import('./components/delivery-lists/DeliveryListDetailRoute.vue'),
    meta: {
      requiresAuth: true,
      title: 'جزئیات لیست',
    }
  },
  {
    path: '/admins',
    name: 'AdminsManagement',
    component: () => import('./components/admins/AdminsManagementRoute.vue'),
    meta: {
      requiresAuth: true,
      roles: ['MANAGER'],
      title: 'ادمین‌ها',
    }
  },
  {
    path: '/settings',
    name: 'Settings',
    component: () => import('./components/settings/SettingsRoute.vue'),
    meta: {
      requiresAuth: true,
      roles: ['MANAGER'],
      title: 'تنظیمات',
    }
  },
  {
    path: '/inventory/:pathMatch(.*)*',
    redirect: '/products',
    meta: { requiresAuth: true }
  },
  {
    path: '/',
    redirect: '/home'
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/home'
  }
];

const router = createRouter({
  history: createWebHistory(),
  routes
});

// Navigation guard: protect authenticated routes
router.beforeEach(async (to, from, next) => {
  const authStore = useAuthStore();
  authStore.checkAuth();

  if (authStore.isAuthenticated && !authStore.sessionValidated) {
    await authStore.refreshCurrentUser();
  }

  const { canAccess } = usePermissions();

  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    next('/login');
  } else if (to.name === 'Login' && authStore.isAuthenticated) {
    next('/home');
  } else if (!canAccess(to.meta)) {
    next({ name: 'Home' });
  } else {
    next();
  }
});

export default router;
