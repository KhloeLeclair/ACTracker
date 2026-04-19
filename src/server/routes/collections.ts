import { and, eq, inArray, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { z } from "zod";
import { collectionEntries, friendships, user, userProfiles, villages } from "../db/schema";
import type { Env } from "../index";
import { newId } from "../lib/id";
import { checkVillageAccess } from "../lib/privacy";
import {
	categorySchema,
	collectionMetadataSchema,
	fireBroadcast,
	itemIdSchema,
	parseJson,
	parseQuery,
	statusSchema,
} from "../lib/validate";
import { optionalAuth, requireAuth } from "../middleware/auth";

export const collectionRoutes = new Hono<{ Bindings: Env }>();

const itemStatusQuerySchema = z.object({
	category: categorySchema,
	itemId: itemIdSchema,
});

/** Get a single item's status across all of the user's villages AND all friends' villages */
collectionRoutes.get("/item-status", requireAuth, async (c) => {
	const db = drizzle(c.env.DB);
	const session = c.get("session");
	const parsed = parseQuery(c, itemStatusQuerySchema);
	if (!parsed.ok) return parsed.response;
	const { category, itemId } = parsed.data;

	const userId = session.user.id;

	// 1. Get user's villages + collection entries for this item in a single query
	const myVillagesRaw = await db
		.select({
			villageId: villages.id,
			villageName: villages.name,
			status: collectionEntries.status,
			wishlisted: collectionEntries.wishlisted,
			tier: collectionEntries.tier,
			metadata: collectionEntries.metadata,
		})
		.from(villages)
		.leftJoin(
			collectionEntries,
			and(
				eq(collectionEntries.villageId, villages.id),
				eq(collectionEntries.category, category),
				eq(collectionEntries.itemId, itemId),
			),
		)
		.where(eq(villages.userId, userId));

	const myVillages = myVillagesRaw.map((v) => ({
		villageId: v.villageId,
		villageName: v.villageName,
		status: v.status ?? null,
		wishlisted: v.wishlisted ?? false,
		tier: v.tier ?? null,
		metadata: v.metadata ?? null,
	}));

	// 2. Get accepted friendships
	const allFriendships = await db
		.select()
		.from(friendships)
		.where(
			and(
				eq(friendships.status, "accepted"),
				or(eq(friendships.requesterId, userId), eq(friendships.recipientId, userId)),
			),
		);

	if (allFriendships.length === 0) {
		return c.json({ myVillages, friendVillages: [] });
	}

	const friendUserIds = allFriendships.map((f) =>
		f.requesterId === userId ? f.recipientId : f.requesterId,
	);

	// 3. Get friend user info (join with profile for displayName)
	const friendUsers = await db
		.select({
			id: user.id,
			name: user.name,
			image: user.image,
			displayName: userProfiles.displayName,
		})
		.from(user)
		.leftJoin(userProfiles, eq(userProfiles.id, user.id))
		.where(
			sql`${user.id} IN (${sql.join(
				friendUserIds.map((id) => sql`${id}`),
				sql`, `,
			)})`,
		);

	const userMap = new Map(friendUsers.map((u) => [u.id, u]));

	// 4. Friend villages + entries in one query
	const friendVillagesRaw = await db
		.select({
			villageId: villages.id,
			villageName: villages.name,
			villageUserId: villages.userId,
			status: collectionEntries.status,
			wishlisted: collectionEntries.wishlisted,
		})
		.from(villages)
		.leftJoin(
			collectionEntries,
			and(
				eq(collectionEntries.villageId, villages.id),
				eq(collectionEntries.category, category),
				eq(collectionEntries.itemId, itemId),
			),
		)
		.where(
			sql`${villages.userId} IN (${sql.join(
				friendUserIds.map((id) => sql`${id}`),
				sql`, `,
			)})`,
		);

	const friendVillages = friendVillagesRaw.map((v) => {
		const friendUser = userMap.get(v.villageUserId);
		return {
			friendId: v.villageUserId,
			friendName: friendUser?.displayName ?? friendUser?.name ?? "Unknown",
			friendImage: friendUser?.image ?? null,
			villageId: v.villageId,
			villageName: v.villageName,
			status: v.status ?? null,
			wishlisted: v.wishlisted ?? false,
		};
	});

	return c.json({ myVillages, friendVillages });
});

/** Batch fetch collection entries for multiple villages at once. Always
 *  scoped to the current user's own villages — no privacy gymnastics, no
 *  friend-village access. Used by the dashboard to avoid N+1 /:villageId
 *  requests when the user has several villages.
 *
 *  Returns a map keyed by villageId. Villages that don't belong to the
 *  caller are silently omitted. */
collectionRoutes.get("/", requireAuth, async (c) => {
	const db = drizzle(c.env.DB);
	const session = c.get("session");

	const raw = (c.req.query("villageIds") ?? "").trim();
	if (!raw) return c.json({});
	const villageIds = raw
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
	if (villageIds.length === 0) return c.json({});
	if (villageIds.length > 50) {
		return c.json({ error: "Too many villageIds (max 50)" }, 400);
	}

	// Verify ownership — any villageId that isn't owned by the caller is
	// dropped silently. This keeps the endpoint safe to call with stale /
	// partially-known ID lists without leaking existence.
	const ownedRows = await db
		.select({ id: villages.id })
		.from(villages)
		.where(and(eq(villages.userId, session.user.id), inArray(villages.id, villageIds)));
	const ownedIds = ownedRows.map((r) => r.id);
	if (ownedIds.length === 0) return c.json({});

	const rows = await db
		.select()
		.from(collectionEntries)
		.where(inArray(collectionEntries.villageId, ownedIds));

	const result: Record<string, typeof rows> = {};
	for (const id of ownedIds) result[id] = [];
	for (const row of rows) {
		const bucket = result[row.villageId];
		if (bucket) bucket.push(row);
	}
	return c.json(result);
});

/** Get all collection entries for a village, optionally filtered by category.
 *  Respects the village owner's privacy setting. */
collectionRoutes.get("/:villageId", optionalAuth, async (c) => {
	const db = drizzle(c.env.DB);
	const villageId = c.req.param("villageId");
	const rawCategory = c.req.query("category");
	const session = c.get("session");

	// Validate optional category query param
	let category: string | undefined;
	if (rawCategory !== undefined) {
		const parsed = categorySchema.safeParse(rawCategory);
		if (!parsed.success) return c.json({ error: "Invalid category" }, 400);
		category = parsed.data;
	}

	const access = await checkVillageAccess(c.env.DB, villageId, session?.user?.id ?? null);
	if (!access.village) {
		return c.json({ error: "Village not found" }, 404);
	}
	if (!access.allowed) {
		return c.json({ error: "This collection is private" }, 403);
	}

	let conditions = eq(collectionEntries.villageId, villageId);
	if (category) {
		conditions = and(conditions, eq(collectionEntries.category, category))!;
	}

	const results = await db.select().from(collectionEntries).where(conditions);

	return c.json(results);
});

/** Get village info — respects privacy */
collectionRoutes.get("/:villageId/info", optionalAuth, async (c) => {
	const db = drizzle(c.env.DB);
	const villageId = c.req.param("villageId");
	const session = c.get("session");

	const access = await checkVillageAccess(c.env.DB, villageId, session?.user?.id ?? null);
	if (!access.village) {
		return c.json({ error: "Village not found" }, 404);
	}
	if (!access.allowed) {
		return c.json({ error: "This village is private" }, 403);
	}

	const [village] = await db.select().from(villages).where(eq(villages.id, villageId));

	const [ownerProfile] = await db
		.select({
			shareSlug: userProfiles.shareSlug,
			displayName: userProfiles.displayName,
			avatarUrl: userProfiles.avatarUrl,
		})
		.from(userProfiles)
		.where(eq(userProfiles.id, village.userId));

	const ec = village.excludedCategories;
	return c.json({
		...village,
		excludedCategories: typeof ec === "string" ? JSON.parse(ec) : ec ?? null,
		ownerSlug: ownerProfile?.shareSlug ?? null,
		ownerName: ownerProfile?.displayName ?? null,
		ownerAvatar: ownerProfile?.avatarUrl ?? null,
	});
});

const upsertEntrySchema = z
	.object({
		category: categorySchema,
		itemId: itemIdSchema,
		status: statusSchema.nullish().or(z.literal("")),
		wishlisted: z.boolean().optional(),
		metadata: collectionMetadataSchema.nullish(),
	})
	.refine((v) => (v.status != null && v.status !== "") || v.wishlisted !== undefined, {
		message: "at least one of status or wishlisted is required",
	});

/** Set/update a collection entry (upsert) */
collectionRoutes.put("/:villageId", requireAuth, async (c) => {
	const db = drizzle(c.env.DB);
	const session = c.get("session");
	const villageId = c.req.param("villageId");
	const parsed = await parseJson(c, upsertEntrySchema);
	if (!parsed.ok) return parsed.response;
	const body = parsed.data;

	const [village] = await db
		.select()
		.from(villages)
		.where(and(eq(villages.id, villageId), eq(villages.userId, session.user.id)));

	if (!village) {
		return c.json({ error: "Village not found" }, 404);
	}

	const now = new Date();

	const [existing] = await db
		.select()
		.from(collectionEntries)
		.where(
			and(
				eq(collectionEntries.villageId, villageId),
				eq(collectionEntries.category, body.category),
				eq(collectionEntries.itemId, body.itemId),
			),
		);

	const tier = body.metadata?.tier != null ? Number(body.metadata.tier) : undefined;
	const statusValue = body.status && body.status !== "" ? body.status : null;

	let entryData: typeof collectionEntries.$inferSelect;
	let created = false;

	if (existing) {
		const updated = await db
			.update(collectionEntries)
			.set({
				status: statusValue,
				...(body.wishlisted !== undefined && { wishlisted: body.wishlisted }),
				...(tier !== undefined && { tier }),
				metadata: body.metadata ?? existing.metadata,
				updatedAt: now,
			})
			.where(eq(collectionEntries.id, existing.id))
			.returning();
		entryData = updated[0];
	} else {
		const entry = {
			id: newId(),
			villageId,
			category: body.category,
			itemId: body.itemId,
			status: statusValue,
			wishlisted: body.wishlisted ?? false,
			tier: tier ?? null,
			metadata: body.metadata ?? null,
			createdAt: now,
			updatedAt: now,
		};
		await db.insert(collectionEntries).values(entry);
		entryData = entry;
		created = true;
	}

	fireBroadcast(c, session.user.id, {
		type: "collection_update",
		villageId,
		entry: entryData,
	});

	return c.json(entryData, created ? 201 : 200);
});

const bulkEntriesSchema = z.object({
	entries: z
		.array(
			z.object({
				category: categorySchema,
				itemId: itemIdSchema,
				status: statusSchema,
				metadata: collectionMetadataSchema.nullish(),
			}),
		)
		.min(1)
		.max(1000),
});

/** Bulk set collection entries */
collectionRoutes.put("/:villageId/bulk", requireAuth, async (c) => {
	const db = drizzle(c.env.DB);
	const session = c.get("session");
	const villageId = c.req.param("villageId");
	const parsed = await parseJson(c, bulkEntriesSchema);
	if (!parsed.ok) return parsed.response;
	const body = parsed.data;

	const [village] = await db
		.select()
		.from(villages)
		.where(and(eq(villages.id, villageId), eq(villages.userId, session.user.id)));

	if (!village) {
		return c.json({ error: "Village not found" }, 404);
	}

	const now = new Date();

	const statements = body.entries.map((entry) => {
		const id = newId();
		const entryTier = entry.metadata?.tier != null ? Number(entry.metadata.tier) : null;
		return db
			.insert(collectionEntries)
			.values({
				id,
				villageId,
				category: entry.category,
				itemId: entry.itemId,
				status: entry.status,
				tier: entryTier,
				metadata: entry.metadata ?? null,
				createdAt: now,
				updatedAt: now,
			})
			.onConflictDoUpdate({
				target: [
					collectionEntries.villageId,
					collectionEntries.category,
					collectionEntries.itemId,
				],
				set: {
					status: entry.status,
					tier: entryTier,
					metadata: entry.metadata ?? null,
					updatedAt: now,
				},
			});
	});

	// D1 batch sends multiple prepared statements in a single round-trip.
	// If any chunk fails, surface a partial-failure response so the client
	// knows exactly how many rows made it in.
	const batchSize = 100;
	let applied = 0;
	try {
		for (let i = 0; i < statements.length; i += batchSize) {
			const chunk = statements.slice(i, i + batchSize) as [
				(typeof statements)[0],
				...typeof statements,
			];
			await db.batch(chunk);
			applied += chunk.length;
		}
	} catch (err) {
		console.error("bulk upsert failed", err);
		return c.json(
			{
				error: "Bulk import partially failed",
				applied,
				total: body.entries.length,
			},
			500,
		);
	}

	fireBroadcast(c, session.user.id, {
		type: "collection_bulk_update",
		villageId,
		count: applied,
	});

	return c.json({ updated: applied });
});

/** Remove a collection entry */
collectionRoutes.delete("/:villageId/:category/:itemId", requireAuth, async (c) => {
	const db = drizzle(c.env.DB);
	const session = c.get("session");
	const villageId = c.req.param("villageId");
	const rawCategory = c.req.param("category");
	const rawItemId = c.req.param("itemId");

	const category = categorySchema.safeParse(rawCategory);
	const itemId = itemIdSchema.safeParse(rawItemId);
	if (!category.success || !itemId.success) {
		return c.json({ error: "Invalid category or item id" }, 400);
	}

	const [village] = await db
		.select()
		.from(villages)
		.where(and(eq(villages.id, villageId), eq(villages.userId, session.user.id)));

	if (!village) {
		return c.json({ error: "Village not found" }, 404);
	}

	await db
		.delete(collectionEntries)
		.where(
			and(
				eq(collectionEntries.villageId, villageId),
				eq(collectionEntries.category, category.data),
				eq(collectionEntries.itemId, itemId.data),
			),
		);

	fireBroadcast(c, session.user.id, {
		type: "collection_delete",
		villageId,
		category: category.data,
		itemId: itemId.data,
	});

	return c.json({ ok: true });
});
