/** Refetch pre-scraped Nookipedia JSON dumps used by the importers.
 *
 *  Reads the API key from `.dev.vars` (preferred; already in .gitignore)
 *  or the `NOOKIPEDIA_API_KEY` env var. Writes each endpoint's response
 *  to `scripts/nookipedia-data/<name>.json`, prettified so diffs read
 *  cleanly. Rate-limited with a small delay so we don't hammer the API.
 *
 *  Usage:
 *    pnpm tsx scripts/fetch-nookipedia.ts              # fetch everything
 *    pnpm tsx scripts/fetch-nookipedia.ts bugs fish    # fetch just these
 *    pnpm tsx scripts/fetch-nookipedia.ts --list       # list targets
 *
 *  The key is never embedded in this file. See `.dev.vars` and the
 *  `.dev.vars.example` checked-in template.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const API_BASE = "https://api.nookipedia.com";
const WIKI_API_BASE = "https://nookipedia.com/api.php";
const OUT_DIR = "scripts/nookipedia-data";
const REQUIRED_HEADERS = { "Accept-Version": "1.6.0" };

interface Target {
	name: string;
	url: string;
	/** Optional post-processor — e.g. Cargo responses wrap the array we want
	 *  under `cargoquery`. */
	transform?: (raw: unknown) => unknown;
	description: string;
}

const TARGETS: Target[] = [
	{
		name: "villagers",
		url: `${API_BASE}/villagers?nhdetails=true`,
		description: "All villagers with NH details block",
	},
	{ name: "bugs", url: `${API_BASE}/nh/bugs`, description: "NH bugs" },
	{ name: "fish", url: `${API_BASE}/nh/fish`, description: "NH fish" },
	{ name: "sea", url: `${API_BASE}/nh/sea`, description: "NH sea creatures" },
	{ name: "art", url: `${API_BASE}/nh/art`, description: "NH artwork" },
	{ name: "items", url: `${API_BASE}/nh/items`, description: "NH misc items/materials" },
	{ name: "furniture", url: `${API_BASE}/nh/furniture`, description: "NH furniture" },
	{ name: "clothing", url: `${API_BASE}/nh/clothing`, description: "NH clothing" },
	{ name: "photos", url: `${API_BASE}/nh/photos`, description: "NH photos & posters" },
	{ name: "interior", url: `${API_BASE}/nh/interior`, description: "NH wallpaper/floors/rugs" },
	{ name: "tools", url: `${API_BASE}/nh/tools`, description: "NH tools" },
	{ name: "recipes", url: `${API_BASE}/nh/recipes`, description: "NH DIY recipes" },
	{
		name: "gyroids",
		url: `${API_BASE}/nh/furniture?category=gyroids`,
		description: "NH gyroids",
	},
	{
		name: "fossils",
		url: `${API_BASE}/nh/fossils/groups`,
		description: "NH fossil groups (Blathers descriptions)",
	},
	{
		name: "fossils-individuals",
		url: `${API_BASE}/nh/fossils/individuals`,
		description: "NH individual fossil pieces",
	},
	{
		name: "npcs",
		url: `${API_BASE}/nh/npcs`,
		description: "NH special NPCs (Isabelle, Blathers, …)",
	},
	{
		name: "events",
		url: `${API_BASE}/nh/events?year=2024`,
		description: "NH events (calendar) — year 2024 baseline",
	},
	{
		name: "songs-cargo",
		url: `${WIKI_API_BASE}?action=cargoquery&tables=song&fields=name,image,image_url,aircheck,aircheck_url,live,live_url,mood,composer,label,debut&limit=500&format=json`,
		description: "K.K. songs (mood/composer/label/audio) via wiki Cargo",
	},
];

// ── Config loading ───────────────────────────────────────────────────────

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

function loadApiKey(): string {
	const env = process.env.NOOKIPEDIA_API_KEY;
	if (env) return env;
	const vars = parseDevVars(".dev.vars");
	const key = vars.NOOKIPEDIA_API_KEY;
	if (!key) {
		throw new Error(
			"Nookipedia API key not found. Add NOOKIPEDIA_API_KEY=<key> to .dev.vars, " +
				"or set NOOKIPEDIA_API_KEY in the environment. The key is never committed.",
		);
	}
	return key;
}

// ── Fetch loop ───────────────────────────────────────────────────────────

async function fetchTarget(t: Target, apiKey: string): Promise<unknown> {
	const res = await fetch(t.url, {
		headers: {
			...REQUIRED_HEADERS,
			"X-API-KEY": apiKey,
			"User-Agent": "ACTracker-importer/1.0 (+https://github.com/actracker)",
		},
	});
	if (!res.ok) {
		const body = await res.text();
		throw new Error(`${t.name}: HTTP ${res.status} ${res.statusText} — ${body.slice(0, 200)}`);
	}
	const json = await res.json();
	return t.transform ? t.transform(json) : json;
}

async function main() {
	const args = process.argv.slice(2);
	if (args.includes("--list") || args.includes("-l")) {
		console.log("Available targets:");
		for (const t of TARGETS) console.log(`  ${t.name.padEnd(22)} ${t.description}`);
		process.exit(0);
	}

	const filters = args.filter((a) => !a.startsWith("-"));
	const targets = filters.length ? TARGETS.filter((t) => filters.includes(t.name)) : TARGETS;
	if (!targets.length) {
		console.error(`No matching targets for: ${filters.join(", ")}`);
		console.error("Run with --list to see available targets.");
		process.exit(1);
	}

	const apiKey = loadApiKey();
	mkdirSync(OUT_DIR, { recursive: true });

	const failures: Array<{ name: string; error: string }> = [];
	for (const t of targets) {
		process.stdout.write(`[fetch] ${t.name.padEnd(22)} … `);
		try {
			const data = await fetchTarget(t, apiKey);
			const out = join(OUT_DIR, `${t.name}.json`);
			writeFileSync(out, `${JSON.stringify(data, null, 2)}\n`);
			const count = Array.isArray(data) ? data.length : "object";
			console.log(`ok (${count} entries)`);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			console.log(`FAILED — ${msg}`);
			failures.push({ name: t.name, error: msg });
		}
		// Gentle rate-limit: 200ms between requests.
		await new Promise((r) => setTimeout(r, 200));
	}

	if (failures.length) {
		console.error(`\n${failures.length} target(s) failed:`);
		for (const f of failures) console.error(`  ${f.name}: ${f.error}`);
		process.exit(1);
	}
	console.log(`\nAll ${targets.length} target(s) fetched → ${OUT_DIR}/`);
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
