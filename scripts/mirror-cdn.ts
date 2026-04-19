/** Mirror nh-cdn.catalogue.ac images to our R2 bucket (acnh-cdn), served
 *  publicly at cdn.actracker.khloeleclair.dev. Keys preserve the upstream
 *  path exactly — e.g. "NpcIcon/rcm.png" — so swapping CDN_BASE in
 *  src/shared/item-image.ts is a drop-in replacement.
 *
 *  Sources of keys:
 *    1. The full item catalog (scripts/build-data.ts pipeline) — every
 *       item's primary image resolves to one key via itemImageKey().
 *    2. Hardcoded nh-cdn URLs baked into src/**\/*.{ts,vue} (dashboard
 *       icons, option pickers, etc.) — harvested via regex so nothing
 *       gets left behind the next time someone adds a literal URL.
 *
 *  Out of scope: acnhcdn.com/art renders, Nookipedia full-body images
 *  stored in data.images. Those stay third-party for now.
 *
 *  R2 credentials come from .dev.vars:
 *    R2_ACCOUNT_ID=...
 *    R2_ACCESS_KEY_ID=...
 *    R2_SECRET_ACCESS_KEY=...
 *
 *  Idempotent: HEADs each key first and skips if present, so reruns
 *  upload only newly-added assets.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	ListObjectsV2Command,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";
import { itemImageKey } from "@shared/item-image";
import { buildAchievements } from "./import-achievements";
import { buildAllCollectibles } from "./import-collectibles";
import { buildAllMiscellaneous } from "./import-misc";
import { buildAllNookipediaItems } from "./import-nookipedia";
import { buildSpecialNpcs } from "./import-special-npcs";
import type { ImportedItem } from "./lib";

const BUCKET = "acnh-cdn";
const UPSTREAM = "https://nh-cdn.catalogue.ac/";
const CONCURRENCY = 12;
// Game assets are content-addressed by filename, so objects never change
// once written. Advertise immutable so Cloudflare's edge cache holds
// them for a year and revalidations never fire.
const CACHE_CONTROL = "public, max-age=31536000, immutable";

/** Companion images beyond the primary CATEGORY_SUBDIR one. Some items
 *  have a second asset on nh-cdn under a different subdir but the same
 *  filename — songs have both a MenuIcon shop icon (primary) and an
 *  Audio/ album art used by SongDetailsTab.vue. These are built
 *  programmatically by the client, so the source-scan regex can't find
 *  them; we have to know about them here. Keep in sync with any client
 *  code that calls buildItemImageUrl("<Subdir>/...") directly. */
const COMPANION_SUBDIRS: Record<string, string[]> = {
	song: ["Audio"],
};

const SOURCE_ROOT = "src";
const SOURCE_EXTS = [".ts", ".tsx", ".vue", ".mts", ".cts"];
// Matches nh-cdn URLs in source, capturing the path (sans `.png`).
// Tolerates quotes, template literals, and trailing punctuation.
const NH_CDN_RE = /nh-cdn\.catalogue\.ac\/([A-Za-z0-9_/\-]+?)\.png/g;

// ── Credentials / S3 client ──────────────────────────────────────────────

function parseDevVars(path: string): Record<string, string> {
	if (!existsSync(path)) return {};
	const out: Record<string, string> = {};
	for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#")) continue;
		const eq = trimmed.indexOf("=");
		if (eq === -1) continue;
		const key = trimmed.slice(0, eq).trim();
		let value = trimmed.slice(eq + 1).trim();
		if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
			value = value.slice(1, -1);
		}
		out[key] = value;
	}
	return out;
}

function makeClient(): S3Client {
	const vars = { ...parseDevVars(".dev.vars"), ...process.env };
	const accountId = vars.R2_ACCOUNT_ID;
	const accessKeyId = vars.R2_ACCESS_KEY_ID;
	const secretAccessKey = vars.R2_SECRET_ACCESS_KEY;
	if (!accountId || !accessKeyId || !secretAccessKey) {
		throw new Error(
			"Missing R2 credentials. Add R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, and " +
				"R2_SECRET_ACCESS_KEY to .dev.vars (create a token in the Cloudflare " +
				"dashboard: R2 → Manage R2 API Tokens).",
		);
	}
	return new S3Client({
		region: "auto",
		endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
		credentials: { accessKeyId, secretAccessKey },
	});
}

// ── Key collection ───────────────────────────────────────────────────────

/** Run the same build pipeline as scripts/build-data.ts to get every
 *  item, then extract the primary image key for each one. Order matches
 *  build-data so cross-ref resolution succeeds (unresolved refs would
 *  spam the console, but don't affect the keys we care about). */
function collectCatalogKeys(): Set<string> {
	const all: ImportedItem[] = [
		...buildAllCollectibles(),
		...buildAchievements(),
		...buildAllMiscellaneous(),
		...buildAllNookipediaItems(),
		...buildSpecialNpcs(),
	];

	const keys = new Set<string>();
	for (const item of all) {
		const key = itemImageKey(item);
		if (key) keys.add(`${key}.png`);
		// Companion assets (e.g. song album art at Audio/<filename>.png).
		// Use the raw item.image filename, not the primary key, since
		// companions share the filename but sit under a different subdir.
		const companions = item.category ? COMPANION_SUBDIRS[item.category] : undefined;
		if (companions && item.image) {
			for (const subdir of companions) {
				keys.add(`${subdir}/${item.image}.png`);
			}
		}
	}
	return keys;
}

/** Walk the Vue/TS source tree and pull every nh-cdn URL literal out.
 *  Catches places where the app hardcodes a CDN path instead of going
 *  through the item catalog (dashboard weather/event icons, picker
 *  presets, OG meta defaults). */
function collectSourceKeys(): Set<string> {
	const keys = new Set<string>();
	for (const file of walk(SOURCE_ROOT)) {
		const text = readFileSync(file, "utf8");
		for (const match of text.matchAll(NH_CDN_RE)) {
			keys.add(`${match[1]}.png`);
		}
	}
	return keys;
}

function* walk(dir: string): Generator<string> {
	for (const entry of readdirSync(dir)) {
		const path = join(dir, entry);
		const st = statSync(path);
		if (st.isDirectory()) {
			yield* walk(path);
		} else if (SOURCE_EXTS.some((ext) => entry.endsWith(ext))) {
			yield path;
		}
	}
}

// ── Upload ───────────────────────────────────────────────────────────────

/** List every existing key in the bucket. One Class A op per 1000 keys,
 *  beats per-file HeadObject (Class B × N) once the bucket is non-trivial
 *  — a few paginated calls instead of thousands of round-trips, and
 *  parallelism on the upload side isn't gated on HEAD latency. */
async function listExistingKeys(s3: S3Client): Promise<Set<string>> {
	const keys = new Set<string>();
	let continuationToken: string | undefined;
	let page = 0;
	do {
		const res = await s3.send(
			new ListObjectsV2Command({ Bucket: BUCKET, ContinuationToken: continuationToken }),
		);
		for (const obj of res.Contents ?? []) {
			if (obj.Key) keys.add(obj.Key);
		}
		continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
		page++;
	} while (continuationToken);
	console.log(`[mirror-cdn] bucket has ${keys.size} existing keys (${page} list page${page === 1 ? "" : "s"})`);
	return keys;
}

async function mirrorOne(
	s3: S3Client,
	key: string,
	existing: Set<string>,
): Promise<"skipped" | "uploaded" | "missing"> {
	if (existing.has(key)) return "skipped";

	const res = await fetch(UPSTREAM + key);
	if (res.status === 404) return "missing";
	if (!res.ok) throw new Error(`upstream ${key}: HTTP ${res.status}`);
	const body = new Uint8Array(await res.arrayBuffer());
	const contentType = res.headers.get("content-type") ?? "image/png";

	await s3.send(
		new PutObjectCommand({
			Bucket: BUCKET,
			Key: key,
			Body: body,
			ContentType: contentType,
			CacheControl: CACHE_CONTROL,
		}),
	);
	return "uploaded";
}

/** Bounded-parallelism worker pool. Simpler than a semaphore and keeps
 *  memory flat vs. Promise.all over thousands of keys. */
async function runPool<T>(
	items: T[],
	limit: number,
	worker: (item: T) => Promise<void>,
): Promise<void> {
	let next = 0;
	async function take(): Promise<void> {
		while (true) {
			const i = next++;
			if (i >= items.length) return;
			await worker(items[i]);
		}
	}
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, take));
}

// ── Main ─────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
	const catalog = collectCatalogKeys();
	const source = collectSourceKeys();
	// Union — dedupe overlaps (item catalog often covers what source refs use).
	const all = new Set<string>([...catalog, ...source]);
	const keys = Array.from(all).sort();

	const sourceOnly = Array.from(source).filter((k) => !catalog.has(k)).length;
	console.log(
		`[mirror-cdn] ${catalog.size} catalog keys + ${sourceOnly} source-only keys = ${keys.length} total`,
	);

	const dryRun = process.argv.includes("--dry-run");
	if (dryRun) {
		for (const k of keys) console.log(`  ${k}`);
		console.log(`[mirror-cdn] dry run — no uploads.`);
		return;
	}

	const s3 = makeClient();
	const existing = await listExistingKeys(s3);
	let uploaded = 0;
	let skipped = 0;
	let missing = 0;
	let failed = 0;
	let done = 0;
	const total = keys.length;
	// Checkpoint logging every N items — uploading each one individually
	// would be noisy at this scale. New uploads still get a line so you
	// can spot what got added on reruns.
	const PROGRESS_EVERY = 100;

	await runPool(keys, CONCURRENCY, async (key) => {
		try {
			const result = await mirrorOne(s3, key, existing);
			if (result === "uploaded") {
				uploaded++;
				console.log(`  + ${key}`);
			} else if (result === "missing") {
				missing++;
				console.warn(`  ? ${key} (404 upstream)`);
			} else {
				skipped++;
			}
		} catch (err) {
			failed++;
			console.error(`  ! ${key}: ${(err as Error).message}`);
		} finally {
			done++;
			if (done % PROGRESS_EVERY === 0 || done === total) {
				console.log(`  … ${done}/${total} processed`);
			}
		}
	});

	console.log(
		`[mirror-cdn] done — uploaded=${uploaded} skipped=${skipped} missing=${missing} failed=${failed}`,
	);
	if (failed > 0) process.exit(1);
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
	main().catch((err) => {
		console.error(err);
		process.exit(1);
	});
}
