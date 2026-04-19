import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";
import type { Env } from "./index";

export function createAuth(env: Env, _request: Request) {
	const db = drizzle(env.DB, { schema });

	return betterAuth({
		database: drizzleAdapter(db, {
			provider: "sqlite",
		}),
		baseURL: env.BASE_URL,
		basePath: "/api/auth",
		secret: env.BETTER_AUTH_SECRET,
		socialProviders: {
			discord: {
				clientId: env.DISCORD_CLIENT_ID,
				clientSecret: env.DISCORD_CLIENT_SECRET,
			},
		},
		trustedOrigins: (() => {
			const origins = [new URL(env.BASE_URL).origin];
			// Only trust local dev origins when BASE_URL itself is local — avoids
			// accepting localhost callbacks in production.
			if (/^https?:\/\/(localhost|127\.0\.0\.1)(:|$|\/)/.test(env.BASE_URL)) {
				origins.push("http://localhost:5173", "http://localhost:8787");
			}
			return origins;
		})(),
		session: {
			cookieCache: {
				enabled: true,
				maxAge: 5 * 60, // 5 minutes
			},
		},
	});
}

export type Auth = ReturnType<typeof createAuth>;
