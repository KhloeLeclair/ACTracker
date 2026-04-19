import type { Context } from "hono";
import { z } from "zod";
import type { Env } from "../index";
import { broadcast } from "./broadcast";

// ── Shared primitive schemas ──

export const CATEGORIES = [
	"villager",
	"special_npc",
	"bug",
	"fish",
	"sea_creature",
	"fossil",
	"art",
	"song",
	"recipe",
	"gyroid",
	"reaction",
	"achievement",
	"furniture",
	"clothing",
	"wallpaper",
	"flooring",
	"rug",
	"tool",
	"fence",
	"photo",
	"poster",
	"plant",
	"material",
] as const;

export const STATUSES = [
	"caught",
	"donated",
	"found",
	"owned",
	"cataloged",
	"learned",
	"grown",
	"planted",
	"met",
	"current",
	"past",
	"in_progress",
	"completed",
] as const;

export const categorySchema = z.enum(CATEGORIES);
export const statusSchema = z.enum(STATUSES);

/** Safe short identifier (game item IDs, etc). */
export const itemIdSchema = z
	.string()
	.min(1)
	.max(100)
	.regex(/^[A-Za-z0-9._:-]+$/, "invalid id");

/** Plain-text user content: no HTML-significant characters and no control chars.
 *  Used for display names, village names, checklist labels, etc — anything
 *  that could be rendered on another user's screen. */
export const plainTextSchema = (max: number) =>
	z
		.string()
		.min(1)
		.max(max)
		.refine((s) => !/[<>]/.test(s), "Must not contain < or >")
		// eslint-disable-next-line no-control-regex
		.refine((s) => !/[\u0000-\u001f\u007f]/.test(s), "Must not contain control characters")
		.transform((s) => s.trim());

export const slugSchema = z
	.string()
	.min(3)
	.max(32)
	.regex(/^[a-zA-Z0-9_-]+$/, "Invalid characters");

/** Validates an IANA timezone via Intl. Falls back to rejection on unknown zones. */
export const timezoneSchema = z
	.string()
	.min(1)
	.max(64)
	.refine((tz) => {
		try {
			new Intl.DateTimeFormat("en-US", { timeZone: tz });
			return true;
		} catch {
			return false;
		}
	}, "Invalid IANA timezone");

/** Metadata blob stored on collection entries. Strict allow-list. */
export const collectionMetadataSchema = z
	.object({
		tier: z.number().int().min(0).max(100).optional(),
		completedTiers: z.array(z.number().int().min(0).max(100)).max(100).optional(),
	})
	.strict();

// ── Helpers ──

type ParseResult<T> = { ok: true; data: T } | { ok: false; response: Response };

function formatZodError(err: z.ZodError): string {
	const first = err.issues[0];
	const path = first.path.length ? `${first.path.join(".")}: ` : "";
	return `${path}${first.message}`;
}

/** Parse a JSON request body against a zod schema. Usage:
 *
 *    const parsed = await parseJson(c, schema)
 *    if (!parsed.ok) return parsed.response
 *    const body = parsed.data
 */
export async function parseJson<T extends z.ZodTypeAny>(
	c: Context<{ Bindings: Env }>,
	schema: T,
): Promise<ParseResult<z.infer<T>>> {
	let body: unknown;
	try {
		body = await c.req.json();
	} catch {
		return { ok: false, response: c.json({ error: "Invalid JSON body" }, 400) };
	}
	const result = schema.safeParse(body);
	if (!result.success) {
		return {
			ok: false,
			response: c.json({ error: formatZodError(result.error) }, 400),
		};
	}
	return { ok: true, data: result.data };
}

export function parseQuery<T extends z.ZodTypeAny>(
	c: Context<{ Bindings: Env }>,
	schema: T,
): ParseResult<z.infer<T>> {
	const result = schema.safeParse(c.req.query());
	if (!result.success) {
		return {
			ok: false,
			response: c.json({ error: formatZodError(result.error) }, 400),
		};
	}
	return { ok: true, data: result.data };
}

// ── Shared broadcast helper ──

/** Fire-and-forget broadcast — never block the response or throw. */
export function fireBroadcast(
	c: { env: Env; executionCtx: ExecutionContext },
	ownerUserId: string,
	message: unknown,
) {
	const p = broadcast(c.env, ownerUserId, message).catch((err) => {
		console.error("broadcast failed", err);
	});
	try {
		c.executionCtx.waitUntil(p);
	} catch {
		// executionCtx not available in some test contexts — let it run detached.
	}
}

/** Detect D1/SQLite UNIQUE constraint violations. */
export function isUniqueConstraintError(err: unknown): boolean {
	const msg = err instanceof Error ? err.message : String(err);
	return /UNIQUE constraint failed|SQLITE_CONSTRAINT/i.test(msg);
}
