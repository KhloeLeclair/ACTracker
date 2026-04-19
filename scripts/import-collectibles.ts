/** xlsx-sourced collectibles: K.K. songs and reactions.
 *
 *  Songs merge xlsx with the wiki's `song` Cargo table for mood/composer/
 *  label/audio metadata that the main Nookipedia REST API doesn't expose.
 *  Reactions are pure xlsx. */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
	generateSQL,
	type ImportedItem,
	imageKey,
	makeId,
	parseBuy,
	parseColors,
	parseEnum,
	parseEvents,
	parseSources,
	readSheet,
	sharedResolver,
	toBool,
	toInt,
	toStr,
} from "./lib";

// ── Cargo enrichment ─────────────────────────────────────────────────────

function nookipediaWikiUrl(name: string): string {
	return `https://nookipedia.com/wiki/${encodeURIComponent(name)}`;
}

/** Decode the small set of HTML entities Nookipedia's Cargo API emits. */
function decodeEntities(s: string): string {
	return s
		.replace(/&amp;/g, "&")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">");
}

/** Normalized key for song name lookups. Strips straight+curly apostrophes
 *  so "K.K. Hop" matches regardless of which source spelled it. */
function normSong(s: string): string {
	return decodeEntities(s)
		.toLowerCase()
		.replace(/[\u2019']/g, "")
		.replace(/[^a-z0-9]/g, "");
}

interface CargoSong {
	name: string;
	image?: string;
	image_url?: string;
	aircheck?: string;
	aircheck_url?: string;
	live?: string;
	live_url?: string;
	mood?: string;
	composer?: string;
	label?: string;
	debut?: string;
}

function loadCargoSongs(): Map<string, CargoSong> {
	const path = "scripts/nookipedia-data/songs-cargo.json";
	const raw = JSON.parse(readFileSync(path, "utf8")) as {
		cargoquery: Array<{ title: Record<string, string> }>;
	};
	const map = new Map<string, CargoSong>();
	for (const row of raw.cargoquery) {
		const t = row.title;
		if (!t?.name) continue;
		const name = decodeEntities(t.name);
		map.set(normSong(name), {
			name,
			image: t.image || undefined,
			image_url: t.image_url || undefined,
			aircheck: t.aircheck || undefined,
			aircheck_url: t.aircheck_url || undefined,
			live: t.live || undefined,
			live_url: t.live_url || undefined,
			// Cargo returns apostrophe variants for "It's hard to say" —
			// normalize so parseEnum sees one form.
			mood: t.mood ? t.mood.replace(/\u2019/g, "'") : undefined,
			composer: t.composer || undefined,
			label: t.label || undefined,
			debut: t.debut || undefined,
		});
	}
	return map;
}

/** xlsx "Source Notes" entries that just restate the mood field ("Possible
 *  song K.K. will play when choosing 'Laid-back.'…"). Redundant with the
 *  Cargo-sourced mood; drop them. */
const MOOD_NOTE_RE = /^Possible song K\.K\. will play when choosing /i;

export function buildSongs(): ImportedItem[] {
	const rows = readSheet("Music");
	const cargo = loadCargoSongs();
	const items: ImportedItem[] = [];
	const missingCargo: string[] = [];

	for (const row of rows) {
		const name = toStr(row.Name);
		if (!name) continue;
		// Skip non-collectible hazure tracks (no sell price).
		if (row.Sell === "NA") continue;

		const internalId = toInt(row["Internal ID"]);
		const id = makeId("song", internalId, name);
		const context = `Music › ${name}`;

		const colors = parseColors(row);
		const cargoRow = cargo.get(normSong(name));
		if (!cargoRow) missingCargo.push(name);

		const rawNotes = toStr(row["Source Notes"]);
		const sourceNotes = rawNotes && !MOOD_NOTE_RE.test(rawNotes) ? rawNotes : null;

		const catalog = parseEnum("Catalog", row.Catalog, context);
		const mood = cargoRow?.mood ? parseEnum("Mood", cargoRow.mood, context) : null;

		items.push({
			id,
			category: "song",
			name,
			image: imageKey(row.Filename),
			data: {
				internalId,
				uniqueEntryId: toStr(row["Unique Entry ID"]),
				filename: toStr(row.Filename),
				wiki_url: nookipediaWikiUrl(name),
				version_added: toStr(row["Version Added"]),
				unlocked: toBool(row["Unlocked?"]) ?? true,
				buy: parseBuy({ sheetBuy: row.Buy }, context),
				sell_price: toInt(row.Sell),
				source: toStr(row.Source),
				source_notes: sourceNotes,
				colors,
				hha_base: toInt(row["HHA Base Points"]),
				catalog,
				mood,
				composer: toStr(cargoRow?.composer),
				label: toStr(cargoRow?.label),
				debut: toStr(cargoRow?.debut),
				images: { cover: cargoRow?.image_url ?? null },
				audio: {
					aircheck: cargoRow?.aircheck_url ?? null,
					live: cargoRow?.live_url ?? null,
				},
			},
		});
	}

	if (missingCargo.length) {
		console.error(
			`[import-collectibles] ${missingCargo.length} songs missing from Nookipedia cargo:`,
			missingCargo,
		);
	}
	return items;
}

export function buildReactions(): ImportedItem[] {
	const rows = readSheet("Reactions");
	const items: ImportedItem[] = [];
	for (const row of rows) {
		const name = toStr(row.Name);
		if (!name) continue;

		const internalId = toInt(row["Internal ID"]);
		const id = makeId("reaction", internalId, name);
		const context = `Reactions › ${name}`;

		const sources = parseSources(row.Source);
		const sourceNotes = toStr(row["Source Notes"]);
		const seasonEvents = parseEvents(row["Season/Event"]);

		items.push({
			id,
			category: "reaction",
			name,
			image: imageKey(row["Icon Filename"]),
			data: {
				internalId,
				uniqueEntryId: toStr(row["Unique Entry ID"]),
				filename: toStr(row["Icon Filename"]),
				wiki_url: nookipediaWikiUrl(name),
				version_added: toStr(row["Version Added"]),
				unlocked: toBool(row["Unlocked?"]) ?? true,
				number: toInt(row["#"]),
				source: sources,
				source_notes: sourceNotes,
				season_event: seasonEvents,
				season_event_exclusive: toBool(row["Season/Event Exclusive"]),
			},
		});
	}
	return items;
}

/** Register songs + reactions with the shared resolver so villager refs
 *  (favorite_song, paradise.song) can resolve. */
export function registerCollectibles(songs: ImportedItem[], reactions: ImportedItem[]): void {
	const resolver = sharedResolver();
	resolver.registerCategory(
		"song",
		songs.map((s) => ({
			id: s.id,
			name: s.name,
			image: s.image,
			internalId: (s.data.internalId as number | null) ?? null,
		})),
	);
	resolver.registerCategory(
		"reaction",
		reactions.map((r) => ({
			id: r.id,
			name: r.name,
			image: r.image,
			internalId: (r.data.internalId as number | null) ?? null,
		})),
	);
}

export function buildAllCollectibles(): ImportedItem[] {
	const songs = buildSongs();
	const reactions = buildReactions();
	registerCollectibles(songs, reactions);
	return [...songs, ...reactions];
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
	const songs = buildSongs();
	const reactions = buildReactions();
	console.log(`-- Collectibles: ${songs.length} songs, ${reactions.length} reactions`);
	console.log(generateSQL([...songs, ...reactions]));
}
