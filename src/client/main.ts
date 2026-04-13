import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import { authClient } from './lib/auth'
import { setPageTitle } from './composables/usePageTitle'
import './assets/styles/theme.css'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('./pages/Home.vue'),
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: () => import('./pages/Dashboard.vue'),
      meta: { requiresAuth: true, title: 'Dashboard' },
    },
    {
      path: '/v/:villageId',
      name: 'village-profile',
      component: () => import('./pages/VillageProfile.vue'),
    },
    {
      path: '/v/:villageId/collection/:category',
      name: 'collection',
      component: () => import('./pages/Collection.vue'),
    },
    {
      // Shortcut: redirect to first village's collection
      path: '/collection/:category',
      name: 'collection-shortcut',
      redirect: (to) => {
        return { name: 'collection', params: { villageId: '_first', category: to.params.category } }
      },
    },
    {
      path: '/villages',
      name: 'villages',
      component: () => import('./pages/Villages.vue'),
      meta: { requiresAuth: true, title: 'Villages' },
    },
    {
      path: '/friends',
      name: 'friends',
      component: () => import('./pages/Friends.vue'),
      meta: { requiresAuth: true, title: 'Friends' },
    },
    {
      path: '/search',
      name: 'search',
      component: () => import('./pages/Search.vue'),
      meta: { requiresAuth: true, title: 'Search' },
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('./pages/Profile.vue'),
      meta: { requiresAuth: true, title: 'Settings' },
    },
    {
      path: '/v/:villageId/turnips',
      name: 'turnips',
      component: () => import('./pages/Turnips.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/import',
      name: 'import',
      component: () => import('./pages/Import.vue'),
      meta: { requiresAuth: true, title: 'Import Save' },
    },
    {
      path: '/u/:slug',
      name: 'shared-profile',
      component: () => import('./pages/SharedProfile.vue'),
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('./pages/Login.vue'),
      meta: { title: 'Sign in' },
    },
    {
      path: '/post-login',
      name: 'post-login',
      component: () => import('./pages/PostLogin.vue'),
      meta: { requiresAuth: true },
    },
  ],
})

// Cache the session check so we don't re-fetch on every navigation
let sessionChecked = false
let isAuthenticated = false

router.beforeEach(async (to) => {
  if (!sessionChecked) {
    try {
      const res = await authClient.getSession()
      isAuthenticated = !!res.data
    } catch {
      isAuthenticated = false
    }
    sessionChecked = true
  }

  if (to.meta.requiresAuth && !isAuthenticated) {
    return { name: 'login' }
  }

  if (to.name === 'login' && isAuthenticated) {
    return { name: 'dashboard' }
  }
})

// Apply page title from route meta. Pages with dynamic titles use usePageTitle
// during setup, which runs after this hook and overrides the default.
router.afterEach((to) => {
  setPageTitle((to.meta.title as string | undefined) ?? null)
})

// Reset cache on sign-out (page reload handles this naturally)
export function resetAuthCache() {
  sessionChecked = false
  isAuthenticated = false
}

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')
