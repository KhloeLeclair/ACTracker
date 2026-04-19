import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { villages } from "../db/schema";
import type { Env } from "../index";
import { requireAuth } from "../middleware/auth";
import { getOrCreateProfile } from "./profile";

/**
 * Single bootstrap endpoint for the client. Returns everything App.vue needs
 * on initial mount — session user, profile, and villages — in one round-trip
 * with the DB reads issued in parallel. Replaces three sequential GETs
 * (/auth/get-session, /profile, /villages) on every page load.
 *
 * Kept intentionally narrow: this is the boot payload, not a general-purpose
 * "read everything about me" endpoint. If a new store needs to hydrate on
 * load, consider whether it belongs in here or whether it can lazy-fetch.
 */
export const meRoutes = new Hono<{ Bindings: Env }>();

meRoutes.use("*", requireAuth);

meRoutes.get("/", async (c) => {
	const db = drizzle(c.env.DB);
	const session = c.get("session");

	const [profile, userVillages] = await Promise.all([
		getOrCreateProfile(db, session.user),
		db.select().from(villages).where(eq(villages.userId, session.user.id)),
	]);

	return c.json({
		user: {
			id: session.user.id,
			name: session.user.name,
			email: session.user.email,
			image: session.user.image,
		},
		profile,
		villages: userVillages,
	});
});
