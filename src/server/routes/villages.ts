import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { z } from "zod";
import { villages } from "../db/schema";
import type { Env } from "../index";
import { newId } from "../lib/id";
import { fireBroadcast, parseJson, plainTextSchema } from "../lib/validate";
import { requireAuth } from "../middleware/auth";

export const villageRoutes = new Hono<{ Bindings: Env }>();

villageRoutes.use("*", requireAuth);

const hemisphereSchema = z.enum(["north", "south"]);

const excludedCategoriesSchema = z.array(z.string()).max(50).nullish();

const createVillageSchema = z.object({
	name: plainTextSchema(50),
	hemisphere: hemisphereSchema,
	nativeFruit: plainTextSchema(20).nullish(),
	weatherSeed: z.number().int().nullish(),
	flagPattern: z.string().max(8192).nullish(),
	excludedCategories: excludedCategoriesSchema,
});

const updateVillageSchema = z.object({
	name: plainTextSchema(50).optional(),
	hemisphere: hemisphereSchema.optional(),
	nativeFruit: plainTextSchema(20).nullish(),
	weatherSeed: z.number().int().nullish(),
	flagPattern: z.string().max(8192).nullish(),
	excludedCategories: excludedCategoriesSchema,
});

/** Parse the JSON-encoded excludedCategories column back to an array for API responses. */
function toVillageResponse(row: Record<string, unknown>) {
	const ec = row.excludedCategories;
	return {
		...row,
		excludedCategories: typeof ec === "string" ? JSON.parse(ec) : ec ?? null,
	};
}

/** List all villages for the current user */
villageRoutes.get("/", async (c) => {
	const db = drizzle(c.env.DB);
	const session = c.get("session");
	const results = await db.select().from(villages).where(eq(villages.userId, session.user.id));
	return c.json(results.map(toVillageResponse));
});

/** Create a new village */
villageRoutes.post("/", async (c) => {
	const db = drizzle(c.env.DB);
	const session = c.get("session");
	const parsed = await parseJson(c, createVillageSchema);
	if (!parsed.ok) return parsed.response;
	const body = parsed.data;

	const now = new Date();
	const excludedCategories = body.excludedCategories ?? null;
	const village = {
		id: newId(),
		userId: session.user.id,
		name: body.name,
		hemisphere: body.hemisphere,
		nativeFruit: body.nativeFruit ?? null,
		weatherSeed: body.weatherSeed ?? null,
		flagPattern: body.flagPattern ?? null,
		excludedCategories: excludedCategories ? JSON.stringify(excludedCategories) : null,
		createdAt: now,
		updatedAt: now,
	};

	await db.insert(villages).values(village);
	return c.json(toVillageResponse(village), 201);
});

/** Update a village */
villageRoutes.patch("/:id", async (c) => {
	const db = drizzle(c.env.DB);
	const session = c.get("session");
	const id = c.req.param("id");
	const parsed = await parseJson(c, updateVillageSchema);
	if (!parsed.ok) return parsed.response;
	const body = parsed.data;

	const [existing] = await db
		.select()
		.from(villages)
		.where(and(eq(villages.id, id), eq(villages.userId, session.user.id)));

	if (!existing) {
		return c.json({ error: "Village not found" }, 404);
	}

	const updated = await db
		.update(villages)
		.set({
			...(body.name !== undefined && { name: body.name }),
			...(body.hemisphere !== undefined && { hemisphere: body.hemisphere }),
			...(body.nativeFruit !== undefined && { nativeFruit: body.nativeFruit }),
			...(body.weatherSeed !== undefined && { weatherSeed: body.weatherSeed }),
			...(body.flagPattern !== undefined && { flagPattern: body.flagPattern }),
			...(body.excludedCategories !== undefined && {
				excludedCategories: body.excludedCategories
					? JSON.stringify(body.excludedCategories)
					: null,
			}),
			updatedAt: new Date(),
		})
		.where(and(eq(villages.id, id), eq(villages.userId, session.user.id)))
		.returning();

	const response = toVillageResponse(updated[0]);
	fireBroadcast(c, session.user.id, {
		type: "village_update",
		villageId: id,
		village: response,
	});

	return c.json(response);
});

/** Delete a village */
villageRoutes.delete("/:id", async (c) => {
	const db = drizzle(c.env.DB);
	const session = c.get("session");
	const id = c.req.param("id");

	const [existing] = await db
		.select()
		.from(villages)
		.where(and(eq(villages.id, id), eq(villages.userId, session.user.id)));

	if (!existing) {
		return c.json({ error: "Village not found" }, 404);
	}

	await db.delete(villages).where(and(eq(villages.id, id), eq(villages.userId, session.user.id)));

	fireBroadcast(c, session.user.id, {
		type: "village_delete",
		villageId: id,
	});

	return c.json({ ok: true });
});
