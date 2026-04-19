import type { UserProfile, Village } from "@shared/types";
import { createAuthClient } from "better-auth/vue";

export const authClient = createAuthClient({
	baseURL: window.location.origin,
});

export const { signIn, signOut, signUp, useSession } = authClient;

/**
 * Client bootstrap — one request, everything App.vue and the router guard
 * need on page load. Hits `/api/me` which returns session user, profile, and
 * villages in a single round-trip with the DB reads parallelized server-side.
 *
 * Replaces three sequential requests (auth/get-session, /profile, /villages)
 * with one. The promise is cached so concurrent callers in the same tick
 * share a single fetch; later navigations hit the resolved promise
 * synchronously.
 *
 * `data` is null when the user isn't signed in (401 from the server). All
 * callers just check `res.data` truthiness for the auth gate — matching the
 * shape of Better Auth's `getSession()` so the migration stays shallow.
 *
 * Call `resetSessionCache()` after sign-out so the next check re-fetches.
 */

export interface BootstrapUser {
	id: string;
	name: string;
	email: string;
	image: string | null;
}

export interface BootstrapData {
	user: BootstrapUser;
	profile: UserProfile;
	villages: Village[];
}

export interface BootstrapResult {
	data: BootstrapData | null;
	error: { status: number; message: string } | null;
}

let bootstrapPromise: Promise<BootstrapResult> | null = null;

export function getCachedSession(): Promise<BootstrapResult> {
	if (!bootstrapPromise) {
		bootstrapPromise = (async () => {
			try {
				const res = await fetch("/api/me", { credentials: "include" });
				if (res.status === 401) return { data: null, error: null };
				if (!res.ok) {
					const body = await res.json().catch(() => ({}) as { error?: string });
					return {
						data: null,
						error: { status: res.status, message: body.error ?? res.statusText },
					};
				}
				const data = (await res.json()) as BootstrapData;
				return { data, error: null };
			} catch (err) {
				return {
					data: null,
					error: {
						status: 0,
						message: err instanceof Error ? err.message : "Network error",
					},
				};
			}
		})();
	}
	return bootstrapPromise;
}

export function resetSessionCache(): void {
	bootstrapPromise = null;
}

/** Patch the cached bootstrap's profile after a local mutation (e.g. the
 *  user saving their display name). Keeps subsequent bootstrap reads fresh
 *  without forcing a re-fetch. No-op if the cache hasn't resolved yet. */
export async function updateCachedProfile(profile: UserProfile): Promise<void> {
	if (!bootstrapPromise) return;
	const res = await bootstrapPromise;
	if (res.data) res.data.profile = profile;
}
