import { weekStartISO } from "@shared/turnips/predict";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { z } from "zod";
import { turnipWeeks, villages } from "../db/schema";
import type { Env } from "../index";
import { newId } from "../lib/id";
import { fireBroadcast, parseJson } from "../lib/validate";
import { requireAuth } from "../middleware/auth";

export const turnipRoutes = new Hono<{ Bindings: Env }>();

turnipRoutes.use("*", requireAuth);

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");
const patternEnum = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).nullable();

const sellPricesSchema = z.array(z.number().int().min(0).max(999).nullable()).length(12).nullable();

const upsertSchema = z.object({
	weekStart: isoDate,
	buyPrice: z.number().int().min(0).max(999).nullable().optional(),
	sellPrices: sellPricesSchema.optional(),
	pattern: patternEnum.optional(),
	previousPattern: patternEnum.optional(),
	source: z.enum(["save", "manual"]).optional(),
});

/** Confirm a village is owned by the current user. Returns the village row or null. */
async function ownVillage(c: any, villageId: string) {
	const db = drizzle(c.env.DB);
	const session = c.get("session");
	const [row] = await db
		.select()
		.from(villages)
		.where(and(eq(villages.id, villageId), eq(villages.userId, session.user.id)));
	return row ?? null;
}

/** GET /api/turnips/current-week?villageIds=a,b,c&weekStart=YYYY-MM-DD —
 *  batch fetch a single week's row for multiple villages at once. Used by the
 *  dashboard to avoid N round-trips. Response is keyed by villageId; villages
 *  with no row for the requested week get `null`. Villages not owned by the
 *  caller are omitted.
 *
 *  `weekStart` should be the client's locally-computed Sunday — the worker
 *  runs in UTC, so deriving it server-side disagrees with the rest of the
 *  system around the Sun↔Sat boundary. Falls back to the UTC week if absent. */
turnipRoutes.get("/current-week", async (c) => {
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

	const weekStartParam = (c.req.query("weekStart") ?? "").trim();
	const weekStart = /^\d{4}-\d{2}-\d{2}$/.test(weekStartParam)
		? weekStartParam
		: weekStartISO(new Date());

	const ownedRows = await db
		.select({ id: villages.id })
		.from(villages)
		.where(and(eq(villages.userId, session.user.id), inArray(villages.id, villageIds)));
	const ownedIds = ownedRows.map((r) => r.id);
	if (ownedIds.length === 0) return c.json({});

	const rows = await db
		.select()
		.from(turnipWeeks)
		.where(and(inArray(turnipWeeks.villageId, ownedIds), eq(turnipWeeks.weekStart, weekStart)));

	const result: Record<string, (typeof rows)[number] | null> = {};
	for (const id of ownedIds) result[id] = null;
	for (const row of rows) result[row.villageId] = row;
	return c.json(result);
});

/** GET /api/turnips/:villageId?from=YYYY-MM-DD&to=YYYY-MM-DD
 *  Returns all weeks for a village. `from`/`to` filter by weekStart inclusive. */
turnipRoutes.get("/:villageId", async (c) => {
	const villageId = c.req.param("villageId");
	if (!(await ownVillage(c, villageId))) {
		return c.json({ error: "Village not found" }, 404);
	}
	const from = c.req.query("from");
	const to = c.req.query("to");

	const db = drizzle(c.env.DB);
	const conds = [eq(turnipWeeks.villageId, villageId)];
	if (from) conds.push(gte(turnipWeeks.weekStart, from));
	if (to) conds.push(lte(turnipWeeks.weekStart, to));

	const rows = await db
		.select()
		.from(turnipWeeks)
		.where(and(...conds));
	return c.json(rows);
});

/** GET /api/turnips/:villageId/:weekStart — single week, or 404. */
turnipRoutes.get("/:villageId/:weekStart", async (c) => {
	const villageId = c.req.param("villageId");
	const weekStart = c.req.param("weekStart");
	if (!(await ownVillage(c, villageId))) {
		return c.json({ error: "Village not found" }, 404);
	}
	const db = drizzle(c.env.DB);
	const [row] = await db
		.select()
		.from(turnipWeeks)
		.where(and(eq(turnipWeeks.villageId, villageId), eq(turnipWeeks.weekStart, weekStart)));
	if (!row) return c.json({ error: "Not found" }, 404);
	return c.json(row);
});

/** PUT /api/turnips/:villageId — upsert a week. Body matches upsertSchema. */
turnipRoutes.put("/:villageId", async (c) => {
	const villageId = c.req.param("villageId");
	if (!(await ownVillage(c, villageId))) {
		return c.json({ error: "Village not found" }, 404);
	}
	const parsed = await parseJson(c, upsertSchema);
	if (!parsed.ok) return parsed.response;
	const body = parsed.data;

	const db = drizzle(c.env.DB);
	const session = c.get("session");

	const [existing] = await db
		.select()
		.from(turnipWeeks)
		.where(
			and(eq(turnipWeeks.villageId, villageId), eq(turnipWeeks.weekStart, body.weekStart)),
		);

	const now = new Date();

	if (existing) {
		// Don't let a manual edit silently overwrite save-sourced ground truth
		// unless the new write is also from a save.
		const incomingSource = body.source ?? "manual";
		if (existing.source === "save" && incomingSource === "manual") {
			// Allow filling in null sell-slots from manual entry, but keep pattern
			// and previousPattern from the save.
			const merged = mergeSellPrices(existing.sellPrices, body.sellPrices ?? null);
			const [updated] = await db
				.update(turnipWeeks)
				.set({
					sellPrices: merged,
					buyPrice: body.buyPrice ?? existing.buyPrice,
					updatedAt: now,
				})
				.where(eq(turnipWeeks.id, existing.id))
				.returning();
			fireBroadcast(c, session.user.id, {
				type: "turnip_update",
				villageId,
				week: updated,
			});
			return c.json(updated);
		}

		const [updated] = await db
			.update(turnipWeeks)
			.set({
				buyPrice: body.buyPrice ?? existing.buyPrice,
				sellPrices: body.sellPrices !== undefined ? body.sellPrices : existing.sellPrices,
				pattern: body.pattern !== undefined ? body.pattern : existing.pattern,
				previousPattern:
					body.previousPattern !== undefined
						? body.previousPattern
						: existing.previousPattern,
				source: incomingSource,
				updatedAt: now,
			})
			.where(eq(turnipWeeks.id, existing.id))
			.returning();
		fireBroadcast(c, session.user.id, {
			type: "turnip_update",
			villageId,
			week: updated,
		});
		return c.json(updated);
	}

	const row = {
		id: newId(),
		villageId,
		weekStart: body.weekStart,
		buyPrice: body.buyPrice ?? null,
		sellPrices: body.sellPrices ?? null,
		pattern: body.pattern ?? null,
		previousPattern: body.previousPattern ?? null,
		source: body.source ?? "manual",
		createdAt: now,
		updatedAt: now,
	};
	await db.insert(turnipWeeks).values(row);
	fireBroadcast(c, session.user.id, {
		type: "turnip_update",
		villageId,
		week: row,
	});
	return c.json(row, 201);
});

/** DELETE /api/turnips/:villageId/:weekStart */
turnipRoutes.delete("/:villageId/:weekStart", async (c) => {
	const villageId = c.req.param("villageId");
	const weekStart = c.req.param("weekStart");
	if (!(await ownVillage(c, villageId))) {
		return c.json({ error: "Village not found" }, 404);
	}
	const db = drizzle(c.env.DB);
	const session = c.get("session");
	await db
		.delete(turnipWeeks)
		.where(and(eq(turnipWeeks.villageId, villageId), eq(turnipWeeks.weekStart, weekStart)));
	fireBroadcast(c, session.user.id, {
		type: "turnip_delete",
		villageId,
		weekStart,
	});
	return c.json({ ok: true });
});

function mergeSellPrices(
	existing: (number | null)[] | null,
	incoming: (number | null)[] | null,
): (number | null)[] | null {
	if (!incoming) return existing;
	if (!existing) return incoming;
	const out: (number | null)[] = [];
	for (let i = 0; i < 12; i++) {
		out.push(existing[i] ?? incoming[i] ?? null);
	}
	return out;
}
