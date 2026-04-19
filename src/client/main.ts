import { createPinia } from "pinia";
import { createApp } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import App from "./App.vue";
import { setPageTitle } from "./composables/usePageTitle";
import { getCachedSession, resetSessionCache } from "./lib/auth";
import "./assets/styles/theme.css";

const router = createRouter({
	history: createWebHistory(),
	routes: [
		{
			path: "/",
			name: "home",
			component: () => import("./pages/Home.vue"),
		},
		{
			path: "/dashboard",
			name: "dashboard",
			component: () => import("./pages/Dashboard.vue"),
			meta: { requiresAuth: true, title: "Dashboard" },
		},
		{
			path: "/v/:villageId",
			name: "village-profile",
			component: () => import("./pages/VillageProfile.vue"),
		},
		{
			// Hierarchical collection browser — up to three optional path
			// segments map to (top, mid, leaf) in the collection tree.
			// All three optional so `/v/X/collection` is valid (root view
			// of the tree), `/v/X/collection/museum` is a branch, and
			// `/v/X/collection/museum/bugs` is a leaf.
			path: "/v/:villageId/collection/:top?/:mid?/:leaf?",
			name: "collection",
			component: () => import("./pages/Collection.vue"),
		},
		{
			// Unscoped shortcut: redirects to the first village's
			// collection view, preserving whatever tree path the user
			// typed.
			path: "/collection/:top?/:mid?/:leaf?",
			name: "collection-shortcut",
			redirect: (to) => ({
				name: "collection",
				params: {
					villageId: "_first",
					top: to.params.top,
					mid: to.params.mid,
					leaf: to.params.leaf,
				},
			}),
		},
		{
			path: "/villages",
			name: "villages",
			component: () => import("./pages/Villages.vue"),
			meta: { requiresAuth: true, title: "Villages" },
		},
		{
			path: "/friends",
			name: "friends",
			component: () => import("./pages/Friends.vue"),
			meta: { requiresAuth: true, title: "Friends" },
		},
		{
			path: "/search",
			name: "search",
			component: () => import("./pages/Search.vue"),
			meta: { requiresAuth: true, title: "Search" },
		},
		{
			path: "/profile",
			name: "profile",
			component: () => import("./pages/Profile.vue"),
			meta: { requiresAuth: true, title: "Settings" },
		},
		{
			path: "/v/:villageId/turnips",
			name: "turnips",
			component: () => import("./pages/Turnips.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/import",
			name: "import",
			component: () => import("./pages/Import.vue"),
			meta: { requiresAuth: true, title: "Import Save" },
		},
		{
			path: "/u/:slug",
			name: "shared-profile",
			component: () => import("./pages/SharedProfile.vue"),
		},
		{
			path: "/credits",
			name: "credits",
			component: () => import("./pages/Credits.vue"),
			meta: { title: "Credits" },
		},
		{
			path: "/login",
			name: "login",
			component: () => import("./pages/Login.vue"),
			meta: { title: "Sign in" },
		},
		{
			path: "/post-login",
			name: "post-login",
			component: () => import("./pages/PostLogin.vue"),
			meta: { requiresAuth: true },
		},
	],
});

// Shared session cache in lib/auth — the first caller (either this guard or
// App.vue's onMounted) kicks off a single getSession() request and everyone
// else awaits it.
router.beforeEach(async (to) => {
	let isAuthenticated = false;
	try {
		const res = await getCachedSession();
		isAuthenticated = !!res.data;
	} catch {
		isAuthenticated = false;
	}

	if (to.meta.requiresAuth && !isAuthenticated) {
		return { name: "login" };
	}

	if (to.name === "login" && isAuthenticated) {
		return { name: "dashboard" };
	}
});

// Apply page title from route meta. Pages with dynamic titles use usePageTitle
// during setup, which runs after this hook and overrides the default.
router.afterEach((to) => {
	setPageTitle((to.meta.title as string | undefined) ?? null);
});

// Reset cache on sign-out (page reload handles this naturally)
export function resetAuthCache() {
	resetSessionCache();
}

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.mount("#app");
