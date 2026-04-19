import { and, eq, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { friendships } from "../db/schema";
import type { Env } from "../index";

/** Compute the user-topic audience for a write: owner + accepted friends. */
export async function computeAudience(db: D1Database, ownerUserId: string): Promise<string[]> {
	const d = drizzle(db);
	const friendRows = await d
		.select({
			requesterId: friendships.requesterId,
			recipientId: friendships.recipientId,
		})
		.from(friendships)
		.where(
			and(
				eq(friendships.status, "accepted"),
				or(
					eq(friendships.requesterId, ownerUserId),
					eq(friendships.recipientId, ownerUserId),
				),
			),
		);
	const audience = new Set<string>([ownerUserId]);
	for (const row of friendRows) {
		audience.add(row.requesterId === ownerUserId ? row.recipientId : row.requesterId);
	}
	return [...audience].map((id) => `user:${id}`);
}

/** Publish a message to the given user-topic tags via the live DO. */
export async function publish(env: Env, tags: string[], message: unknown): Promise<void> {
	if (tags.length === 0) return;
	const id = env.LIVE_SESSION.idFromName("live");
	const stub = env.LIVE_SESSION.get(id);
	await stub.fetch("https://do/publish", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ tags, message }),
	});
}

/** Convenience: compute audience and publish in one call. */
export async function broadcast(env: Env, ownerUserId: string, message: unknown): Promise<void> {
	const tags = await computeAudience(env.DB, ownerUserId);
	await publish(env, tags, message);
}
