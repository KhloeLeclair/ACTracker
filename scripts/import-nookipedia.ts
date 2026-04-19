/** Nookipedia-enriched importer.
 *
 *  Reads the pre-fetched JSON dumps under scripts/nookipedia-data/ and
 *  merges them with xlsx-only fields from Data.xlsx to produce one
 *  category's worth of items at a time. Nookipedia is the source of
 *  truth for overlapping fields; the xlsx fills in whatever Nookipedia
 *  doesn't expose (HHA scoring, some colors, Blathers flavor text, etc.)
 *  and carries the internal IDs save-file tooling relies on.
 *
 *  To refresh the source JSON, run `pnpm fetch:nookipedia`. Each importer
 *  here operates on the checked-in JSON so builds are reproducible
 *  without an API key.
 *
 *  Cross-references (villager → song, house → wallpaper, etc.) resolve
 *  through the module-level `sharedResolver()` from scripts/lib/. The
 *  orchestrator in build-data.ts calls `buildAllNookipediaItems()` after
 *  importing collectibles (songs/reactions) so the resolver is populated
 *  before villager cross-refs are queried.
 */

import { fileURLToPath } from "node:url";
import {
	type BuyOption,
	generateSQL,
	type ImportedItem,
	type ItemRef,
	imageKey,
	loadNookipedia,
	makeId,
	makeVariantId,
	parseBuy,
	parseColors,
	parseEnum,
	parseEvents,
	parseHhaConcepts,
	parseLabelThemes,
	parseStyles,
	readSheet,
	sharedResolver,
	toBool,
	toFloat,
	toHexColor,
	toInt,
	toSize,
	toStr,
	toTimeRange,
} from "./lib";

// ── Shared helpers ───────────────────────────────────────────────────────

/** Normalized key for name → name lookups within this module. */
const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Build a Nookipedia wiki URL from an item's canonical name. Used as a
 *  fallback when we don't have the wiki URL explicitly. */
function wikiUrl(name: string): string {
	return `https://nookipedia.com/wiki/${encodeURIComponent(name)}`;
}

/** Read the per-sheet HHA fields (category, base points, concepts, series).
 *  The xlsx is authoritative for these — Nookipedia carries hha_category
 *  and hha_base for furniture but not concepts/series. */
function readHha(row: Record<string, unknown>, context: string): {
	category: number | null;
	base: number | null;
	concepts: string[];
	series: string | null;
	set: string | null;
} {
	return {
		category: parseEnum("HhaCategory", row["HHA Category"], context),
		base: toInt(row["HHA Base Points"]),
		concepts: parseHhaConcepts(row),
		series: toStr(row["HHA Series"]),
		set: toStr(row["HHA Set"]),
	};
}

/** Parse the spreadsheet's `Interact` column into an (interactable bool,
 *  interaction kind enum) pair. The raw column mixes "Yes"/"No" bools with
 *  capability labels (Bed/Chair/Music Player/etc.) — we separate them. */
function readInteract(raw: unknown, context: string): {
	interactable: boolean | null;
	interaction_kind: number | null;
} {
	const s = toStr(raw);
	if (!s) return { interactable: null, interaction_kind: null };
	const asBool = toBool(s);
	if (asBool !== null) return { interactable: asBool, interaction_kind: null };
	// A capability label implies interactable = true.
	const kind = parseEnum("InteractionKind", s, context);
	return { interactable: kind !== null, interaction_kind: kind };
}

/** Normalize Nookipedia `availability[]` into the common `{from, note}`
 *  shape used throughout `data`. The art endpoint uniquely returns a
 *  plain string here; every other endpoint returns an array. */
interface NookipediaAvailability {
	from: string;
	note?: string;
}
function normalizeAvailability(a: NookipediaAvailability[] | string | null | undefined): Array<{ from: string; note: string | null }> {
	if (!a) return [];
	if (typeof a === "string") return [{ from: a, note: null }];
	if (!Array.isArray(a)) return [];
	return a.map((e) => ({ from: e.from, note: toStr(e.note) }));
}

// ── Critters (bugs / fish / sea creatures) ───────────────────────────────

interface NPCritterHemi {
	times_by_month: Record<string, string>;
	months_array: number[];
}
interface NPCritterBase {
	name: string;
	url: string;
	number: number;
	image_url: string;
	render_url: string;
	location: string;
	rarity: string;
	total_catch: number;
	sell_nook: number;
	tank_width: number;
	tank_length: number;
	catchphrases: string[];
	north: NPCritterHemi;
	south: NPCritterHemi;
}
interface NPBug extends NPCritterBase { weather: string; sell_flick: number }
interface NPFish extends NPCritterBase { shadow_size: string; sell_cj: number }
interface NPSeaCreature extends NPCritterBase { shadow_size: string; shadow_movement: string }

/** Nookipedia returns an object keyed "1".."12" with "NA" for off-months;
 *  our schema uses integer keys and converts the time-range string. */
function pickActiveTimes(times: Record<string, string>): Record<number, { startHour: number; endHour: number } | null> {
	const out: Record<number, { startHour: number; endHour: number } | null> = {};
	for (let m = 1; m <= 12; m++) {
		const v = times[String(m)];
		if (!v || v === "NA") continue;
		out[m] = toTimeRange(v);
	}
	return out;
}

function xlsxCritterExtras(row: Record<string, unknown>, context: string) {
	return {
		description: toStr(row.Description),
		hha_base: toInt(row["HHA Base Points"]),
		hha_category: parseEnum("HhaCategory", row["HHA Category"], context),
		colors: parseColors(row),
		catch_phrase: toStr(row["Catch phrase"]),
		spawn_rates: toStr(row["Spawn Rates"]),
		lighting_type: parseEnum("LightingType", row["Lighting Type"], context),
	};
}

function buildCritter(
	category: "bug" | "fish" | "sea_creature",
	row: Record<string, unknown>,
	match: NPCritterBase,
	extraFields: (m: NPCritterBase) => Record<string, unknown>,
): ImportedItem {
	const name = match.name;
	const context = `${category} › ${name}`;
	const internalId = toInt(row["Internal ID"]);
	const id = makeId(category, internalId, name);
	const extras = xlsxCritterExtras(row, context);
	const rarity = parseEnum("Rarity", match.rarity, context);

	return {
		id,
		category,
		name,
		image: imageKey(row["Icon Filename"]),
		data: {
			internalId,
			uniqueEntryId: toStr(row["Unique Entry ID"]),
			filename: toStr(row["Icon Filename"]),
			wiki_url: match.url || wikiUrl(name),
			version_added: toStr(row["Version Added"]),
			unlocked: toBool(row["Unlocked?"]) ?? true,
			number: match.number,
			location: toStr(match.location),
			rarity,
			total_catch: match.total_catch,
			sell_nook: match.sell_nook,
			sell_price: match.sell_nook, // back-compat mirror
			tank_width: match.tank_width,
			tank_length: match.tank_length,
			catchphrases: match.catchphrases ?? [],
			north_months: match.north.months_array,
			north_times: pickActiveTimes(match.north.times_by_month),
			south_months: match.south.months_array,
			south_times: pickActiveTimes(match.south.times_by_month),
			description: extras.description,
			catch_phrase: extras.catch_phrase,
			spawn_rates: extras.spawn_rates,
			hha_base: extras.hha_base,
			hha_category: extras.hha_category,
			lighting_type: extras.lighting_type,
			colors: extras.colors,
			icon_filename: toStr(row["Icon Filename"]),
			critterpedia_filename: toStr(row["Critterpedia Filename"]),
			furniture_filename: toStr(row["Furniture Filename"]),
			images: {
				icon: match.image_url || null,
				render: match.render_url || null,
			},
			size: toSize(row.Size),
			surface: toBool(row.Surface),
			...extraFields(match),
		},
	};
}

export function importBugs(): ImportedItem[] {
	const rows = readSheet("Insects");
	const np = loadNookipedia<NPBug[]>("bugs");
	const byName = new Map<string, NPBug>();
	for (const b of np) byName.set(norm(b.name), b);

	const items: ImportedItem[] = [];
	const missing: string[] = [];
	for (const row of rows) {
		const name = toStr(row.Name);
		if (!name) continue;
		const match = byName.get(norm(name));
		if (!match) { missing.push(name); continue; }
		items.push(buildCritter("bug", row, match, (m) => {
			const b = m as NPBug;
			return {
				weather: parseEnum("Weather", b.weather, `bug › ${name}`),
				sell_flick: b.sell_flick,
			};
		}));
	}
	if (missing.length) console.error(`[import-nookipedia] ${missing.length} bugs unmatched:`, missing);
	return items;
}

export function importFish(): ImportedItem[] {
	const rows = readSheet("Fish");
	const np = loadNookipedia<NPFish[]>("fish");
	const byName = new Map<string, NPFish>();
	for (const f of np) byName.set(norm(f.name), f);

	const items: ImportedItem[] = [];
	const missing: string[] = [];
	for (const row of rows) {
		const name = toStr(row.Name);
		if (!name) continue;
		const match = byName.get(norm(name));
		if (!match) { missing.push(name); continue; }
		const ctx = `fish › ${name}`;
		items.push(buildCritter("fish", row, match, (m) => {
			const f = m as NPFish;
			return {
				shadow: parseEnum("Shadow", f.shadow_size, ctx),
				sell_cj: f.sell_cj,
				catch_difficulty: parseEnum("CatchDifficulty", row["Catch Difficulty"], ctx),
				vision: parseEnum("Vision", row.Vision, ctx),
			};
		}));
	}
	if (missing.length) console.error(`[import-nookipedia] ${missing.length} fish unmatched:`, missing);
	return items;
}

export function importSeaCreatures(): ImportedItem[] {
	const rows = readSheet("Sea Creatures");
	const np = loadNookipedia<NPSeaCreature[]>("sea");
	const byName = new Map<string, NPSeaCreature>();
	for (const s of np) byName.set(norm(s.name), s);

	const items: ImportedItem[] = [];
	const missing: string[] = [];
	for (const row of rows) {
		const name = toStr(row.Name);
		if (!name) continue;
		const match = byName.get(norm(name));
		if (!match) { missing.push(name); continue; }
		const ctx = `sea_creature › ${name}`;
		items.push(buildCritter("sea_creature", row, match, (m) => {
			const s = m as NPSeaCreature;
			return {
				shadow: parseEnum("Shadow", s.shadow_size, ctx),
				shadow_movement: parseEnum("MovementSpeed", s.shadow_movement, ctx),
			};
		}));
	}
	if (missing.length) console.error(`[import-nookipedia] ${missing.length} sea creatures unmatched:`, missing);
	return items;
}

// ── Art ──────────────────────────────────────────────────────────────────

interface NPArtInfo {
	description?: string;
	image_url?: string;
	texture_url?: string;
}
interface NPArt {
	name: string;
	url: string;
	has_fake: boolean;
	art_name?: string;
	art_type?: string;
	author?: string;
	year?: string;
	art_style?: string;
	// Art endpoint uniquely returns a scalar bells price here; everywhere else is an array.
	buy?: number | Array<{ price?: number; currency?: string }>;
	sell?: number;
	// Art endpoint returns availability as a string; other endpoints return an array.
	availability?: string | NookipediaAvailability[];
	width?: number;
	length?: number;
	real_info?: NPArtInfo;
	fake_info?: NPArtInfo;
}

export function importArt(): ImportedItem[] {
	const rows = readSheet("Artwork");
	const np = loadNookipedia<NPArt[]>("art");
	const byName = new Map<string, NPArt>();
	for (const a of np) byName.set(norm(a.name), a);

	// Dedup xlsx to genuine-only rows so we have one anchor per piece.
	const xlsxByName = new Map<string, Record<string, unknown>>();
	for (const row of rows) {
		if (toStr(row.Genuine)?.toLowerCase() !== "yes") continue;
		const name = toStr(row.Name);
		if (!name) continue;
		xlsxByName.set(norm(name), row);
	}

	const items: ImportedItem[] = [];
	const unmatched: string[] = [];
	for (const a of np) {
		const row = xlsxByName.get(norm(a.name));
		if (!row) { unmatched.push(a.name); continue; }
		const name = a.name;
		const context = `art › ${name}`;
		const internalId = toInt(row["Internal ID"]);
		const id = makeId("art", internalId, name);
		const hha = readHha(row, context);
		const colors = parseColors(row);
		const artType = parseEnum("ArtType", a.art_type, context);
		const subcategory = parseEnum("ArtCategory", row.Category, context);
		const catalog = parseEnum("Catalog", row.Catalog, context);
		const interact = readInteract(row.Interact, context);

		// Nookipedia's art endpoint uniquely returns `buy` as a scalar
		// number (bells only). Normalize to the common array shape.
		const npBuy = typeof a.buy === "number" ? [{ price: a.buy, currency: "Bells" }] : a.buy ?? null;
		const buy: BuyOption[] = parseBuy({
			sheetBuy: row.Buy,
			nookipediaBuy: npBuy,
		}, context);

		items.push({
			id,
			category: "art",
			name,
			image: imageKey(row.Filename),
			data: {
				internalId,
				uniqueEntryId: toStr(row["Unique Entry ID"]),
				filename: toStr(row.Filename),
				wiki_url: a.url || wikiUrl(name),
				version_added: toStr(row["Version Added"]),
				unlocked: toBool(row["Unlocked?"]) ?? true,
				art_type: artType,
				subcategory,
				real_title: toStr(a.art_name),
				artist: toStr(a.author),
				year: toStr(a.year),
				art_style: toStr(a.art_style),
				size: toSize(row.Size),
				has_fake: a.has_fake ?? null,
				buy,
				sell_price: toInt(a.sell ?? row.Sell),
				availability: normalizeAvailability(a.availability),
				tag: toStr(row.Tag),
				colors,
				hha_base: hha.base,
				hha_category: hha.category,
				hha_concepts: hha.concepts,
				hha_series: hha.series,
				themes: hha.concepts,
				catalog,
				real_info: a.real_info
					? {
						description: toStr(a.real_info.description),
						image_url: toStr(a.real_info.image_url),
						texture_url: toStr(a.real_info.texture_url),
					}
					: null,
				fake_info: a.has_fake && a.fake_info
					? {
						description: toStr(a.fake_info.description),
						image_url: toStr(a.fake_info.image_url),
						texture_url: toStr(a.fake_info.texture_url),
					}
					: null,
				interactable: interact.interactable,
				speaker_type: parseEnum("SpeakerType", row["Speaker Type"], context),
				lighting_type: parseEnum("LightingType", row["Lighting Type"], context),
			},
		});
	}
	if (unmatched.length) console.error(`[import-nookipedia] ${unmatched.length} art pieces unmatched in xlsx:`, unmatched);
	return items;
}

// ── Fossils ──────────────────────────────────────────────────────────────

interface NPFossilIndividual {
	name: string;
	url: string;
	image_url?: string;
	fossil_group?: string;
	interactable?: boolean;
	sell?: number;
	hha_base?: number;
	width?: number;
	length?: number;
	colors?: string[];
}
interface NPFossilGroup {
	name: string;
	url: string;
	room?: string;
	description?: string;
	fossils?: string[];
}

export function importFossils(): ImportedItem[] {
	const rows = readSheet("Fossils");
	const indiv = loadNookipedia<NPFossilIndividual[]>("fossils-individuals");
	const groups = loadNookipedia<NPFossilGroup[]>("fossils");
	const indivByName = new Map<string, NPFossilIndividual>();
	for (const f of indiv) indivByName.set(norm(f.name), f);
	const groupByName = new Map<string, NPFossilGroup>();
	for (const g of groups) groupByName.set(norm(g.name), g);

	const items: ImportedItem[] = [];
	const unmatched: string[] = [];
	for (const row of rows) {
		const name = toStr(row.Name);
		if (!name) continue;
		const context = `fossil › ${name}`;
		const match = indivByName.get(norm(name));
		const group = match?.fossil_group ? groupByName.get(norm(match.fossil_group)) : null;
		const internalId = toInt(row["Internal ID"]);
		const id = makeId("fossil", internalId, name);
		const interact = readInteract(row.Interact, context);
		const catalog = parseEnum("Catalog", row.Catalog, context);
		const colors = match?.colors?.length ? match.colors : parseColors(row);
		const museumStr = toStr(row.Museum);
		const room = parseEnum("MuseumRoom", museumStr, context);
		const size = toSize(row.Size) ??
			(match?.width && match?.length ? { width: match.width, length: match.length } : null);

		if (!match) unmatched.push(name);

		// Only expose `fossil_group` when the group contains more than one
		// fossil — singletons get no group affiliation since there's nothing
		// to filter by.
		const fossilGroup = match?.fossil_group && (group?.fossils?.length ?? 0) > 1
			? match.fossil_group
			: null;

		items.push({
			id,
			category: "fossil",
			name,
			image: imageKey(row.Filename),
			data: {
				internalId,
				uniqueEntryId: toStr(row["Unique Entry ID"]),
				filename: toStr(row.Filename),
				wiki_url: match?.url || wikiUrl(name),
				version_added: toStr(row["Version Added"]),
				unlocked: toBool(row["Unlocked?"]) ?? true,
				fossil_group: fossilGroup,
				museum_room: room,
				description: toStr(group?.description ?? row.Description),
				sell_price: toInt(match?.sell ?? row.Sell),
				buy: parseBuy({ sheetBuy: row.Buy }, context),
				hha_base: toInt(match?.hha_base ?? row["HHA Base Points"]),
				size,
				colors,
				interactable: interact.interactable,
				catalog,
				images: { icon: match?.image_url ?? null },
			},
		});
	}
	if (unmatched.length) console.error(`[import-nookipedia] ${unmatched.length} fossils unmatched:`, unmatched);
	return items;
}

// ── Recipes ──────────────────────────────────────────────────────────────

interface NPRecipe {
	url: string;
	name: string;
	image_url?: string;
	serial_id?: string;
	sell?: number;
	recipes_to_unlock?: number;
	materials?: Array<{ name: string; count: number }>;
	availability?: NookipediaAvailability[];
	buy?: Array<{ price?: number; currency?: string }>;
}

const RECIPE_COOKING_CATEGORIES = new Set(["savory", "sweet"]);

// Recipes can craft anything from any of these categories; probe in
// likelihood order. `interior` is split into wallpaper/flooring/rug
// subcategories, so those need their own entries alongside it.
const RECIPE_CRAFTED_CANDIDATES = [
	"furniture",
	"interior_structure",
	"wallpaper",
	"flooring",
	"rug",
	"interior",
	"tool",
	"fence",
	"gyroid",
	"clothing",
	"photo",
	"poster",
	"art",
	"material",
	"plant",
];
// Cooking recipes take fish/sea creatures/bugs as ingredients, in
// addition to the usual plants and materials.
const RECIPE_MATERIAL_CANDIDATES = [
	"material",
	"plant",
	"fish",
	"sea_creature",
	"bug",
	...RECIPE_CRAFTED_CANDIDATES.filter(
		(c) => c !== "material" && c !== "plant",
	),
];

export function importRecipes(): ImportedItem[] {
	const rows = readSheet("Recipes");
	const np = loadNookipedia<NPRecipe[]>("recipes");
	const byName = new Map<string, NPRecipe>();
	for (const r of np) byName.set(norm(r.name), r);
	const resolver = sharedResolver();

	const items: ImportedItem[] = [];
	for (const row of rows) {
		const name = toStr(row.Name);
		if (!name) continue;
		const context = `recipe › ${name}`;
		const match = byName.get(norm(name));
		const internalId = toInt(row["Internal ID"]);
		const id = makeId("recipe", internalId, name);
		const category = parseEnum("RecipeCategory", row.Category, context);
		const isCooking = typeof row.Category === "string" && RECIPE_COOKING_CATEGORIES.has(row.Category.toLowerCase());
		const craftedInternalId = toInt(row["Crafted Item Internal ID"]);

		// Materials: prefer Nookipedia (already structured as name+count);
		// fall back to the 6 paired Material/#N columns on the sheet.
		const rawMaterials: Array<{ name: string; count: number }> = match?.materials ? [...match.materials] : [];
		if (!rawMaterials.length) {
			for (let i = 1; i <= 6; i++) {
				const mname = toStr(row[`Material ${i}`]);
				const count = toInt(row[`#${i}`]) ?? 1;
				if (mname) rawMaterials.push({ name: mname, count });
			}
		}

		// Resolve each material to a catalog item so the UI can render a
		// rich chip with an icon and drill-through. Silent per-category
		// probe, then log one miss if everything fails.
		const materials = rawMaterials.map((m) => {
			let ref: ItemRef | null = null;
			for (const cat of RECIPE_MATERIAL_CANDIDATES) {
				const tryRef = resolver.resolveByName({
					sourceCategory: "recipe", sourceId: id, sourceName: name,
					field: "materials", targetCategory: cat, targetName: m.name,
					silent: true,
				});
				if (tryRef.id) { ref = tryRef; break; }
			}
			if (!ref) {
				resolver.resolveByName({
					sourceCategory: "recipe", sourceId: id, sourceName: name,
					field: "materials", targetCategory: "(any)", targetName: m.name,
				});
			}
			return {
				id: ref?.id ?? null,
				name: m.name,
				image: ref?.image ?? null,
				count: m.count,
			};
		});

		// Crafted item: resolve from internal ID across every plausible
		// category. Record a single miss if all probes fail.
		let craftedItem: ItemRef | null = null;
		if (craftedInternalId != null) {
			for (const cat of RECIPE_CRAFTED_CANDIDATES) {
				const tryRef = resolver.resolveByInternalId({
					sourceCategory: "recipe", sourceId: id, sourceName: name,
					field: "crafted_item", targetCategory: cat, internalId: craftedInternalId,
					silent: true,
				});
				if (tryRef) {
					craftedItem = { ...tryRef, name };
					break;
				}
			}
			if (!craftedItem) {
				resolver.resolveByName({
					sourceCategory: "recipe", sourceId: id, sourceName: name,
					field: "crafted_item", targetCategory: "(any)",
					targetName: `internalId=${craftedInternalId}`,
				});
			}
		}

		items.push({
			id,
			category: "recipe",
			name,
			image: imageKey(row["DIY Icon Filename"], isCooking ? "CookingIcon" : undefined),
			data: {
				internalId,
				uniqueEntryId: toStr(row["Unique Entry ID"]),
				filename: toStr(row["DIY Icon Filename"]),
				wiki_url: match?.url || wikiUrl(name),
				version_added: toStr(row["Version Added"]),
				unlocked: toBool(row["Unlocked?"]) ?? true,
				diy_icon_filename: toStr(row["DIY Icon Filename"]),
				crafted_item_internal_id: craftedInternalId,
				crafted_item: craftedItem,
				recipe_category: category,
				card_color: toStr(row["Card Color"]),
				serial_id: toStr(match?.serial_id ?? row["Serial ID"]),
				season_event: parseEvents(row["Season/Event"]),
				season_event_exclusive: toBool(row["Season/Event Exclusive"]),
				materials,
				sell_price: toInt(match?.sell ?? row.Sell),
				buy: parseBuy({ sheetBuy: row.Buy, nookipediaBuy: match?.buy ?? null }, context),
				recipes_to_unlock: toInt(match?.recipes_to_unlock),
				availability: normalizeAvailability(match?.availability),
			},
		});
	}
	return items;
}

// ── Furniture-like: dedup-vs-spread primitive ────────────────────────────

interface NPFurnVariation {
	variation: string;
	pattern: string;
	image_url: string;
	colors: string[];
}
interface NPFurniture {
	url: string;
	name: string;
	category: string;
	item_series?: string;
	item_set?: string;
	hha_category?: string;
	tag?: string;
	hha_base?: number;
	lucky?: boolean;
	lucky_season?: string;
	sell?: number;
	variation_total?: number;
	pattern_total?: number;
	customizable?: boolean;
	custom_kits?: number;
	custom_kit_type?: string;
	custom_body_part?: string;
	custom_pattern_part?: string;
	height?: string | number;
	door_decor?: boolean;
	version_added?: string;
	unlocked?: boolean;
	notes?: string;
	grid_width?: number;
	grid_length?: number;
	themes?: string[];
	functions?: string[];
	availability?: NookipediaAvailability[];
	buy?: Array<{ price?: number; currency?: string }>;
	variations?: NPFurnVariation[];
}

const NP_FURN_SUBCATEGORY: Record<string, string> = {
	Housewares: "housewares",
	Miscellaneous: "miscellaneous",
	"Wall-mounted": "wall-mounted",
	"Ceiling Decor": "ceiling",
	"Interior Structure": "interior-structure",
	"Interior Structures": "interior-structure",
};

/** Decide if an item family should stay deduped (one item with variations[])
 *  vs. spread into one ImportedItem per xlsx row. Per the plan:
 *  customizable → dedup; not customizable → spread. */
function isCustomizable(np: { customizable?: boolean } | null | undefined, rows: Record<string, unknown>[]): boolean {
	if (np?.customizable) return true;
	for (const r of rows) {
		if (toBool(r["Body Customize"])) return true;
		if (toBool(r["Pattern Customize"])) return true;
		if (toBool(r.Customize)) return true;
		if (toInt(r["Cyrus Customize Price"]) !== null) return true;
	}
	return false;
}

/** Group xlsx rows by Internal ID (falling back to Name when missing). */
function groupByInternalId(rows: Record<string, unknown>[]): Array<{ key: string; internalId: number | null; rows: Record<string, unknown>[] }> {
	const out = new Map<string, { key: string; internalId: number | null; rows: Record<string, unknown>[] }>();
	for (const row of rows) {
		const iid = toInt(row["Internal ID"]);
		const name = toStr(row.Name);
		if (!name) continue;
		const key = iid !== null ? `iid:${iid}` : `name:${name}`;
		const entry = out.get(key) ?? { key, internalId: iid, rows: [] };
		entry.rows.push(row);
		out.set(key, entry);
	}
	return [...out.values()];
}

/** Build the typed variation list for a customizable family. Prefers
 *  Nookipedia's per-variation metadata (image URL, colors); pulls
 *  Variant ID + Unique Entry ID from the xlsx rows by matching on the
 *  variation/pattern text when possible. */
function buildVariations(
	npVariations: NPFurnVariation[] | undefined,
	xlsxRows: Record<string, unknown>[],
): Array<{
	variation: string | null;
	pattern: string | null;
	image_url: string | null;
	colors: string[];
	variant_id: number | null;
	unique_entry_id: string | null;
}> {
	if (!npVariations?.length) {
		// No Nookipedia variations — synthesize from xlsx only.
		return xlsxRows.map((r) => ({
			variation: toStr(r.Variation),
			pattern: toStr(r.Pattern),
			image_url: null,
			colors: parseColors(r),
			variant_id: toInt(r["Variant ID"]),
			unique_entry_id: toStr(r["Unique Entry ID"]),
		}));
	}
	// Match each Nookipedia variation to the xlsx row that carries the same
	// variation + pattern text.
	return npVariations.map((v) => {
		const match = xlsxRows.find((r) => {
			const vv = toStr(r.Variation) ?? "";
			const pp = toStr(r.Pattern) ?? "";
			return vv === (v.variation ?? "") && pp === (v.pattern ?? "");
		}) ?? xlsxRows[0];
		return {
			variation: toStr(v.variation),
			pattern: toStr(v.pattern),
			image_url: toStr(v.image_url),
			colors: v.colors ?? [],
			variant_id: toInt(match?.["Variant ID"]),
			unique_entry_id: toStr(match?.["Unique Entry ID"]),
		};
	});
}

/** Build one ImportedItem for a customizable family. Primary image comes
 *  from the first xlsx row; variations[] carries per-variant data. */
function buildFurnitureDeduped(
	family: { key: string; internalId: number | null; rows: Record<string, unknown>[] },
	match: NPFurniture | null,
	subcategory: string | null,
): ImportedItem {
	const row = family.rows[0];
	const name = toStr(row.Name) ?? "";
	const isInteriorStructure = subcategory === "interior-structure";
	const category = isInteriorStructure ? "interior_structure" : "furniture";
	const storedSubcategory = isInteriorStructure ? null : subcategory;
	const context = `${category} › ${name}`;
	const id = makeId(category, family.internalId, name);
	const hha = readHha(row, context);
	const colors = match?.variations?.flatMap((v) => v.colors ?? []) ?? parseColors(row);
	const dedupedColors = [...new Set(colors)];
	const variations = buildVariations(match?.variations, family.rows);
	const interact = readInteract(row.Interact, context);
	const catalog = parseEnum("Catalog", row.Catalog, context);

	const hhaCategory = match?.hha_category ? parseEnum("HhaCategory", match.hha_category, context) : hha.category;
	const kitType = parseEnum("KitType", row["Kit Type"], context);

	return {
		id,
		category,
		name,
		image: imageKey(row.Filename),
		data: {
			internalId: family.internalId,
			uniqueEntryId: toStr(row["Unique Entry ID"]),
			filename: toStr(row.Filename),
			wiki_url: match?.url || wikiUrl(name),
			version_added: toStr(match?.version_added ?? row["Version Added"]),
			unlocked: match?.unlocked ?? (toBool(row["Unlocked?"]) ?? true),
			subcategory: storedSubcategory,
			item_series: toStr(match?.item_series) ?? hha.series,
			item_set: toStr(match?.item_set) ?? hha.set,
			themes: match?.themes ?? hha.concepts,
			functions: match?.functions ?? [],
			tag: toStr(match?.tag ?? row.Tag),
			hha_category: hhaCategory,
			hha_base: toInt(match?.hha_base ?? hha.base),
			hha_concepts: hha.concepts,
			hha_series: hha.series,
			lucky: match?.lucky ?? null,
			lucky_season: toStr(match?.lucky_season),
			catalog,
			sell_price: toInt(match?.sell ?? row.Sell),
			buy: parseBuy({ sheetBuy: row.Buy, exchangePrice: row["Exchange Price"], exchangeCurrency: row["Exchange Currency"], nookipediaBuy: match?.buy ?? null }, context),
			customizable: true,
			custom_kits: toInt(match?.custom_kits ?? row["Kit Cost"]),
			kit_type: kitType,
			custom_body_part: toStr(match?.custom_body_part ?? row["Body Title"]),
			custom_pattern_part: toStr(match?.custom_pattern_part ?? row["Pattern Title"]),
			variation_total: toInt(match?.variation_total ?? variations.length),
			pattern_total: toInt(match?.pattern_total),
			grid_width: toInt(match?.grid_width),
			grid_length: toInt(match?.grid_length),
			height: toFloat(match?.height),
			door_decor: match?.door_decor ?? toBool(row["Door Deco"]),
			outdoor: toBool(row.Outdoor),
			interactable: interact.interactable,
			interaction_kind: interact.interaction_kind,
			surface: toBool(row.Surface),
			speaker_type: parseEnum("SpeakerType", row["Speaker Type"], context),
			lighting_type: parseEnum("LightingType", row["Lighting Type"], context),
			sound_type: parseEnum("SoundType", row["Sound Type"], context),
			stack_size: toInt(row["Stack Size"]),
			food_power: toInt(row["Food Power"]),
			size: toSize(row.Size),
			colors: dedupedColors,
			season_event: parseEvents(row["Season/Event"]),
			season_event_exclusive: toBool(row["Season/Event Exclusive"]),
			availability: normalizeAvailability(match?.availability),
			variations,
			notes: toStr(match?.notes),
			cyrus_price: toInt(row["Cyrus Customize Price"]),
		},
	};
}

/** Build N ImportedItems (one per xlsx row) for a non-customizable family. */
function buildFurnitureSpread(
	family: { key: string; internalId: number | null; rows: Record<string, unknown>[] },
	match: NPFurniture | null,
	subcategory: string | null,
): ImportedItem[] {
	const out: ImportedItem[] = [];
	const isInteriorStructure = subcategory === "interior-structure";
	const category = isInteriorStructure ? "interior_structure" : "furniture";
	const storedSubcategory = isInteriorStructure ? null : subcategory;
	for (const row of family.rows) {
		const name = toStr(row.Name) ?? "";
		const variantId = toInt(row["Variant ID"]);
		const id = makeVariantId(category, family.internalId, variantId, name);
		const context = `${category} › ${name} (variant ${variantId ?? "-"})`;
		const hha = readHha(row, context);
		const colors = parseColors(row);
		const interact = readInteract(row.Interact, context);
		const catalog = parseEnum("Catalog", row.Catalog, context);

		out.push({
			id,
			category,
			name,
			image: imageKey(row.Filename),
			data: {
				internalId: family.internalId,
				uniqueEntryId: toStr(row["Unique Entry ID"]),
				filename: toStr(row.Filename),
				wiki_url: match?.url || wikiUrl(name),
				version_added: toStr(match?.version_added ?? row["Version Added"]),
				unlocked: match?.unlocked ?? (toBool(row["Unlocked?"]) ?? true),
				subcategory: storedSubcategory,
				variation_name: toStr(row.Variation),
				pattern_name: toStr(row.Pattern),
				variant_id: variantId,
				item_series: toStr(match?.item_series) ?? hha.series,
				item_set: toStr(match?.item_set) ?? hha.set,
				themes: hha.concepts,
				functions: match?.functions ?? [],
				tag: toStr(match?.tag ?? row.Tag),
				hha_category: parseEnum("HhaCategory", match?.hha_category ?? row["HHA Category"], context) ?? hha.category,
				hha_base: toInt(match?.hha_base ?? hha.base),
				hha_concepts: hha.concepts,
				hha_series: hha.series,
				lucky: match?.lucky ?? null,
				lucky_season: toStr(match?.lucky_season),
				catalog,
				sell_price: toInt(match?.sell ?? row.Sell),
				buy: parseBuy({ sheetBuy: row.Buy, exchangePrice: row["Exchange Price"], exchangeCurrency: row["Exchange Currency"], nookipediaBuy: match?.buy ?? null }, context),
				customizable: false,
				kit_type: parseEnum("KitType", row["Kit Type"], context),
				grid_width: toInt(match?.grid_width),
				grid_length: toInt(match?.grid_length),
				height: toFloat(match?.height),
				door_decor: match?.door_decor ?? toBool(row["Door Deco"]),
				outdoor: toBool(row.Outdoor),
				interactable: interact.interactable,
				interaction_kind: interact.interaction_kind,
				surface: toBool(row.Surface),
				speaker_type: parseEnum("SpeakerType", row["Speaker Type"], context),
				lighting_type: parseEnum("LightingType", row["Lighting Type"], context),
				sound_type: parseEnum("SoundType", row["Sound Type"], context),
				stack_size: toInt(row["Stack Size"]),
				food_power: toInt(row["Food Power"]),
				size: toSize(row.Size),
				colors,
				season_event: parseEvents(row["Season/Event"]),
				season_event_exclusive: toBool(row["Season/Event Exclusive"]),
				availability: normalizeAvailability(match?.availability),
				notes: toStr(match?.notes),
				cyrus_price: toInt(row["Cyrus Customize Price"]),
			},
		});
	}
	return out;
}

export function importFurniture(): ImportedItem[] {
	const sheets = ["Housewares", "Miscellaneous", "Wall-mounted", "Ceiling Decor", "Interior Structures"];
	const np = loadNookipedia<NPFurniture[]>("furniture");
	const byName = new Map<string, NPFurniture>();
	for (const f of np) byName.set(norm(f.name), f);

	const items: ImportedItem[] = [];
	for (const sheet of sheets) {
		const rows = readSheet(sheet);
		const families = groupByInternalId(rows);
		for (const family of families) {
			const name = toStr(family.rows[0].Name) ?? "";
			const match = byName.get(norm(name)) ?? null;
			const subcategory = match ? NP_FURN_SUBCATEGORY[match.category] ?? null : NP_FURN_SUBCATEGORY[sheet] ?? null;
			if (isCustomizable(match, family.rows)) {
				items.push(buildFurnitureDeduped(family, match, subcategory));
			} else {
				items.push(...buildFurnitureSpread(family, match, subcategory));
			}
		}
	}

	// Register for villager paradise cross-refs (by internal ID). Split
	// by category so the resolver lookups match what ended up in the DB.
	const resolver = sharedResolver();
	const toRef = (i: ImportedItem) => ({
		id: i.id,
		name: i.name,
		image: i.image,
		internalId: (i.data.internalId as number | null) ?? null,
	});
	resolver.registerCategory(
		"furniture",
		items.filter((i) => i.category === "furniture").map(toRef),
	);
	resolver.registerCategory(
		"interior_structure",
		items.filter((i) => i.category === "interior_structure").map(toRef),
	);

	return items;
}

// ── Interior (wallpaper / flooring / rug) ────────────────────────────────

interface NPInterior {
	url: string;
	name: string;
	image_url?: string;
	category: "Wallpaper" | "Floors" | "Rugs";
	item_series?: string;
	item_set?: string;
	hha_category?: string;
	tag?: string;
	hha_base?: number;
	sell?: number;
	version_added?: string;
	unlocked?: boolean;
	notes?: string;
	grid_width?: number | string;
	grid_length?: number | string;
	themes?: string[];
	colors?: string[];
	availability?: NookipediaAvailability[];
	buy?: Array<{ price?: number; currency?: string }>;
}

const INTERIOR_TARGETS: Record<string, { sheet: string; category: string }> = {
	Wallpaper: { sheet: "Wallpaper", category: "wallpaper" },
	Floors: { sheet: "Floors", category: "flooring" },
	Rugs: { sheet: "Rugs", category: "rug" },
};

export function importInteriors(): ImportedItem[] {
	const np = loadNookipedia<NPInterior[]>("interior");
	const items: ImportedItem[] = [];

	for (const [npCategory, { sheet, category }] of Object.entries(INTERIOR_TARGETS)) {
		const rows = readSheet(sheet);
		const rowByName = new Map<string, Record<string, unknown>>();
		for (const r of rows) {
			const n = toStr(r.Name);
			if (n) rowByName.set(norm(n), r);
		}

		for (const entry of np) {
			if (entry.category !== npCategory) continue;
			const name = entry.name;
			const context = `${category} › ${name}`;
			const row = rowByName.get(norm(name));
			if (!row) {
				// Nookipedia-only row (unusual). Build a minimal item.
				items.push({
					id: makeId(category, null, name),
					category,
					name,
					image: null,
					data: {
						internalId: null,
						uniqueEntryId: null,
						filename: null,
						wiki_url: entry.url || wikiUrl(name),
						version_added: toStr(entry.version_added),
						unlocked: entry.unlocked ?? true,
						item_series: toStr(entry.item_series),
						item_set: toStr(entry.item_set),
						themes: entry.themes ?? [],
						colors: entry.colors ?? [],
						hha_category: parseEnum("HhaCategory", entry.hha_category, context),
						hha_base: toInt(entry.hha_base),
						tag: toStr(entry.tag),
						catalog: null,
						sell_price: toInt(entry.sell),
						buy: parseBuy({ nookipediaBuy: entry.buy ?? null }, context),
						grid_width: toInt(entry.grid_width),
						grid_length: toInt(entry.grid_length),
						availability: normalizeAvailability(entry.availability),
						season_event: [],
						season_event_exclusive: null,
						notes: toStr(entry.notes),
					},
				});
				continue;
			}
			rowByName.delete(norm(name)); // mark consumed

			const internalId = toInt(row["Internal ID"]);
			const id = makeId(category, internalId, name);
			const hha = readHha(row, context);
			const colors = entry.colors?.length ? entry.colors : parseColors(row);
			const catalog = parseEnum("Catalog", row.Catalog, context);
			const sizeCategory = parseEnum("RugSize", row["Size Category"], context);

			items.push({
				id,
				category,
				name,
				image: imageKey(row.Filename),
				data: {
					internalId,
					uniqueEntryId: toStr(row["Unique Entry ID"]),
					filename: toStr(row.Filename),
					wiki_url: entry.url || wikiUrl(name),
					version_added: toStr(entry.version_added ?? row["Version Added"]),
					unlocked: entry.unlocked ?? (toBool(row["Unlocked?"]) ?? true),
					item_series: toStr(entry.item_series) ?? hha.series,
					item_set: toStr(entry.item_set),
					themes: entry.themes ?? hha.concepts,
					hha_category: parseEnum("HhaCategory", entry.hha_category ?? row["HHA Category"], context),
					hha_base: toInt(entry.hha_base ?? hha.base),
					hha_concepts: hha.concepts,
					hha_series: hha.series,
					tag: toStr(entry.tag ?? row.Tag),
					catalog,
					sell_price: toInt(entry.sell ?? row.Sell),
					buy: parseBuy({ sheetBuy: row.Buy, exchangePrice: row["Exchange Price"], exchangeCurrency: row["Exchange Currency"], nookipediaBuy: entry.buy ?? null }, context),
					colors,
					size: toSize(row.Size),
					grid_width: toInt(entry.grid_width),
					grid_length: toInt(entry.grid_length),
					availability: normalizeAvailability(entry.availability),
					season_event: parseEvents(row["Season/Event"]),
					season_event_exclusive: toBool(row["Season/Event Exclusive"]),
					notes: toStr(entry.notes),
					// wallpaper-only
					vfx: toBool(row.VFX),
					vfx_type: parseEnum("VfxType", row["VFX Type"], context),
					window_type: parseEnum("WindowType", row["Window Type"], context),
					pane_type: parseEnum("PaneType", row["Pane Type"], context),
					curtain_type: parseEnum("CurtainType", row["Curtain Type"], context),
					curtain_color: toStr(row["Curtain Color"]),
					window_color: toStr(row["Window Color"]),
					ceiling_type: parseEnum("CeilingType", row["Ceiling Type"], context),
					// rug-only
					size_category: sizeCategory,
				},
			});
		}

		// Any xlsx rows without a Nookipedia counterpart — emit as xlsx-only.
		for (const [, row] of rowByName) {
			const name = toStr(row.Name) ?? "";
			const context = `${category} › ${name}`;
			const internalId = toInt(row["Internal ID"]);
			const hha = readHha(row, context);
			const colors = parseColors(row);
			const catalog = parseEnum("Catalog", row.Catalog, context);
			items.push({
				id: makeId(category, internalId, name),
				category,
				name,
				image: imageKey(row.Filename),
				data: {
					internalId,
					uniqueEntryId: toStr(row["Unique Entry ID"]),
					filename: toStr(row.Filename),
					wiki_url: wikiUrl(name),
					version_added: toStr(row["Version Added"]),
					unlocked: toBool(row["Unlocked?"]) ?? true,
					themes: hha.concepts,
					hha_category: hha.category,
					hha_base: hha.base,
					hha_concepts: hha.concepts,
					hha_series: hha.series,
					tag: toStr(row.Tag),
					catalog,
					sell_price: toInt(row.Sell),
					buy: parseBuy({ sheetBuy: row.Buy, exchangePrice: row["Exchange Price"], exchangeCurrency: row["Exchange Currency"] }, context),
					colors,
					size: toSize(row.Size),
					availability: [],
					season_event: parseEvents(row["Season/Event"]),
					season_event_exclusive: toBool(row["Season/Event Exclusive"]),
					vfx: toBool(row.VFX),
					vfx_type: parseEnum("VfxType", row["VFX Type"], context),
					window_type: parseEnum("WindowType", row["Window Type"], context),
					pane_type: parseEnum("PaneType", row["Pane Type"], context),
					curtain_type: parseEnum("CurtainType", row["Curtain Type"], context),
					size_category: parseEnum("RugSize", row["Size Category"], context),
				},
			});
		}
	}

	// Register for villager house cross-refs.
	const resolver = sharedResolver();
	for (const target of ["wallpaper", "flooring", "rug"]) {
		const filtered = items.filter((i) => i.category === target);
		resolver.registerCategory(target, filtered.map((i) => ({
			id: i.id,
			name: i.name,
			image: i.image,
			internalId: (i.data.internalId as number | null) ?? null,
		})));
	}

	return items;
}

// ── Gyroids ──────────────────────────────────────────────────────────────

interface NPGyroidVariation {
	variation: string;
	image_url: string;
	colors: string[];
}
interface NPGyroid {
	url: string;
	name: string;
	hha_base?: number;
	sell?: number;
	variation_total?: number;
	customizable?: boolean;
	custom_kits?: number;
	custom_kit_type?: string;
	custom_body_part?: string;
	cyrus_price?: number;
	sound?: string;
	version_added?: string;
	unlocked?: boolean;
	notes?: string;
	grid_width?: number;
	grid_length?: number;
	availability?: NookipediaAvailability[];
	buy?: Array<{ price?: number; currency?: string }>;
	variations?: NPGyroidVariation[];
}

export function importGyroids(): ImportedItem[] {
	const rows = readSheet("Gyroids");
	const np = loadNookipedia<NPGyroid[]>("gyroids");
	const byName = new Map<string, NPGyroid>();
	for (const g of np) byName.set(norm(g.name), g);

	const families = groupByInternalId(rows);
	const items: ImportedItem[] = [];
	for (const family of families) {
		const name = toStr(family.rows[0].Name) ?? "";
		const context = `gyroid › ${name}`;
		const match = byName.get(norm(name)) ?? null;
		const internalId = family.internalId;
		const id = makeId("gyroid", internalId, name);
		const row = family.rows[0];
		const hha = readHha(row, context);
		const colors = match?.variations?.flatMap((v) => v.colors ?? []) ?? parseColors(row);
		const dedupedColors = [...new Set(colors)];
		const catalog = parseEnum("Catalog", row.Catalog, context);
		const customizable = match?.customizable ?? toBool(row["Body Customize"]) ?? false;
		const variations = match?.variations?.map((v) => {
			const r = family.rows.find((rr) => toStr(rr.Variation) === (v.variation ?? "")) ?? family.rows[0];
			return {
				variation: toStr(v.variation),
				pattern: null,
				image_url: toStr(v.image_url),
				colors: v.colors ?? [],
				variant_id: toInt(r?.["Variant ID"]),
				unique_entry_id: toStr(r?.["Unique Entry ID"]),
			};
		}) ?? buildVariations(undefined, family.rows);

		items.push({
			id,
			category: "gyroid",
			name,
			image: imageKey(row.Filename),
			data: {
				internalId,
				uniqueEntryId: toStr(row["Unique Entry ID"]),
				filename: toStr(row.Filename),
				wiki_url: match?.url || wikiUrl(name),
				version_added: toStr(match?.version_added ?? row["Version Added"]),
				unlocked: match?.unlocked ?? (toBool(row["Unlocked?"]) ?? true),
				sound_type: parseEnum("SoundType", match?.sound ?? row["Sound Type"], context),
				customizable,
				cyrus_price: toInt(match?.cyrus_price ?? row["Cyrus Customize Price"]),
				colors: dedupedColors,
				hha_base: toInt(match?.hha_base ?? hha.base),
				hha_category: hha.category,
				hha_concepts: hha.concepts,
				hha_series: hha.series,
				sell_price: toInt(match?.sell ?? row.Sell),
				buy: parseBuy({ sheetBuy: row.Buy, exchangePrice: row["Exchange Price"], exchangeCurrency: row["Exchange Currency"], nookipediaBuy: match?.buy ?? null }, context),
				catalog,
				variations,
				availability: normalizeAvailability(match?.availability),
				season_event: parseEvents(row["Season/Event"]),
				season_event_exclusive: toBool(row["Season/Event Exclusive"]),
				notes: toStr(match?.notes),
				variation_total: toInt(match?.variation_total ?? variations.length),
			},
		});
	}
	return items;
}

// ── Tools + Fencing ──────────────────────────────────────────────────────

interface NPToolVariation {
	variation: string;
	image_url: string;
	colors: string[];
}
interface NPTool {
	url: string;
	name: string;
	uses?: number;
	hha_base?: number;
	sell?: number;
	customizable?: boolean;
	custom_kits?: number;
	custom_body_part?: string;
	version_added?: string;
	unlocked?: boolean;
	notes?: string;
	availability?: NookipediaAvailability[];
	buy?: Array<{ price?: number; currency?: string }>;
	variations?: NPToolVariation[];
}

export function importTools(): ImportedItem[] {
	const np = loadNookipedia<NPTool[]>("tools");
	const byName = new Map<string, NPTool>();
	for (const t of np) byName.set(norm(t.name), t);

	const items: ImportedItem[] = [];

	const process = (sheet: string, category: "tool" | "fence") => {
		const rows = readSheet(sheet);
		const families = groupByInternalId(rows);
		for (const family of families) {
			const name = toStr(family.rows[0].Name) ?? "";
			const match = byName.get(norm(name)) ?? null;
			const row = family.rows[0];
			const context = `${category} › ${name}`;
			const internalId = family.internalId;
			const id = makeId(category, internalId, name);
			const hha = readHha(row, context);
			const colors = match?.variations?.flatMap((v) => v.colors ?? []) ?? parseColors(row);
			const dedupedColors = [...new Set(colors)];
			const catalog = parseEnum("Catalog", row.Catalog, context);
			const customizable = match?.customizable ?? toBool(row.Customize) ?? false;

			// Tools are almost always customizable (kit-based). Default to dedup.
			const variations = match?.variations?.map((v) => {
				const r = family.rows.find((rr) => toStr(rr.Variation) === (v.variation ?? "")) ?? family.rows[0];
				return {
					variation: toStr(v.variation),
					pattern: null,
					image_url: toStr(v.image_url),
					colors: v.colors ?? [],
					variant_id: toInt(r?.["Variant ID"]),
					unique_entry_id: toStr(r?.["Unique Entry ID"]),
				};
			}) ?? buildVariations(undefined, family.rows);

			items.push({
				id,
				category,
				name,
				image: imageKey(row.Filename),
				data: {
					internalId,
					uniqueEntryId: toStr(row["Unique Entry ID"]),
					filename: toStr(row.Filename),
					wiki_url: match?.url || wikiUrl(name),
					version_added: toStr(match?.version_added ?? row["Version Added"]),
					unlocked: match?.unlocked ?? (toBool(row["Unlocked?"]) ?? true),
					uses: category === "tool" ? toInt(match?.uses ?? row.Uses) : null,
					colors: dedupedColors,
					customizable,
					hha_base: toInt(match?.hha_base ?? hha.base),
					hha_concepts: hha.concepts,
					sell_price: toInt(match?.sell ?? row.Sell),
					buy: parseBuy({ sheetBuy: row.Buy, exchangePrice: row["Exchange Price"], exchangeCurrency: row["Exchange Currency"], nookipediaBuy: match?.buy ?? null }, context),
					catalog,
					variations,
					set: toStr(row.Set),
					stack_size: toInt(row["Stack Size"]),
					food_power: toInt(row["Food Power"]),
					lighting_type: parseEnum("LightingType", row["Lighting Type"], context),
					availability: normalizeAvailability(match?.availability),
					season_event: parseEvents(row["Season/Event"]),
					season_event_exclusive: toBool(row["Season/Event Exclusive"]),
					notes: toStr(match?.notes),
				},
			});
		}
	};

	process("ToolsGoods", "tool");
	process("Fencing", "fence");
	return items;
}

// ── Clothing ─────────────────────────────────────────────────────────────

interface NPClothingVariation {
	variation: string;
	image_url: string;
	colors: string[];
}
interface NPClothing {
	url: string;
	name: string;
	category: string;
	sell?: number;
	variation_total?: number;
	vill_equip?: boolean;
	seasonality?: string;
	version_added?: string;
	unlocked?: boolean;
	notes?: string;
	label_themes?: string[];
	styles?: string[];
	availability?: NookipediaAvailability[];
	buy?: Array<{ price?: number; currency?: string }>;
	variations?: NPClothingVariation[];
}

const NP_CLOTHING_SUBCATEGORY: Record<string, string> = {
	Tops: "tops",
	Bottoms: "bottoms",
	"Dress-Up": "dress-up",
	Headwear: "headwear",
	Accessories: "accessories",
	Socks: "socks",
	Shoes: "shoes",
	Bags: "bags",
	Umbrellas: "umbrellas",
	"Clothing Other": "other",
};
const CLOTHING_SHEETS = Object.keys(NP_CLOTHING_SUBCATEGORY);

export function importClothing(): ImportedItem[] {
	const np = loadNookipedia<NPClothing[]>("clothing");
	const byName = new Map<string, NPClothing>();
	for (const c of np) byName.set(norm(c.name), c);

	const items: ImportedItem[] = [];
	for (const sheet of CLOTHING_SHEETS) {
		const rows = readSheet(sheet);
		const subcategory = NP_CLOTHING_SUBCATEGORY[sheet];
		for (const row of rows) {
			const name = toStr(row.Name);
			if (!name) continue;
			const context = `${subcategory} › ${name}`;
			const match = byName.get(norm(name)) ?? null;
			const internalId = toInt(row["Internal ID"]);
			const variantId = toInt(row["Variant ID"]);
			const id = makeVariantId("clothing", internalId, variantId, name);
			const variationName = toStr(row.Variation);
			const variantMatch = variationName
				? match?.variations?.find((v) => v.variation === variationName)
				: match?.variations?.[0];

			const colors = variantMatch?.colors?.length ? variantMatch.colors : parseColors(row);
			const styles = parseStyles(row).map((s) => parseEnum("Style", s, context)).filter((n): n is number => n !== null);
			const catalog = parseEnum("Catalog", row.Catalog, context);
			const seasonEvents = parseEvents(row["Season/Event"]);

			// The xlsx Closet/Storage Image cells carry inline PNGs, not text
			// filenames, so they serialize as empty strings. The actual CDN
			// filename lives in `Filename`. Use it directly.
			const clothingFilename = toStr(row.Filename);

			items.push({
				id,
				category: "clothing",
				name,
				image: imageKey(clothingFilename),
				data: {
					internalId,
					uniqueEntryId: toStr(row["Unique Entry ID"]),
					filename: clothingFilename,
					wiki_url: match?.url || wikiUrl(name),
					version_added: toStr(match?.version_added ?? row["Version Added"]),
					unlocked: match?.unlocked ?? (toBool(row["Unlocked?"]) ?? true),
					subcategory,
					variation_name: variationName,
					variation_image_url: toStr(variantMatch?.image_url),
					variant_id: variantId,
					label_themes: match?.label_themes ?? parseLabelThemes(row["Label Themes"]),
					styles,
					gender: parseEnum("ClothingGender", row.Gender, context),
					villager_gender: parseEnum("ClothingGender", row["Villager Gender"], context),
					seasonality: parseEnum("Season", match?.seasonality ?? row.Seasonality ?? row["Seasonal Availability"], context),
					// "Mannequin Season" can be compound ("Summer; Winter" for items
					// that show on two seasonal mannequins). Parse as an array.
					mannequin_season: (() => {
						const raw = toStr(row["Mannequin Season"]);
						if (!raw) return null;
						const parts = raw.split(";").map((s) => s.trim()).filter(Boolean);
						if (parts.length <= 1) return parseEnum("Season", raw, context);
						return parts.map((p) => parseEnum("Season", p, context)).filter((n): n is number => n !== null);
					})(),
					vill_equip: match?.vill_equip ?? toBool(row["Villager Equippable"]),
					type: toStr(row.Type),
					primary_shape: toStr(row["Primary Shape"]),
					secondary_shape: toStr(row["Secondary Shape"]),
					sort_order: toInt(row["Sort Order"]),
					catalog,
					sell_price: toInt(match?.sell ?? row.Sell),
					buy: parseBuy({ sheetBuy: row.Buy, exchangePrice: row["Exchange Price"], exchangeCurrency: row["Exchange Currency"], nookipediaBuy: match?.buy ?? null }, context),
					hha_base: toInt(row["HHA Base Points"]),
					colors,
					size: toSize(row.Size),
					season_event: seasonEvents,
					season_event_exclusive: toBool(row["Season/Event Exclusive"]),
					availability: normalizeAvailability(match?.availability),
					notes: toStr(match?.notes),
					clothgroup_id: toInt(row["ClothGroup ID"]),
				},
			});
		}
	}

	// Register for villager cross-refs (default_clothing, umbrella).
	const resolver = sharedResolver();
	resolver.registerCategory("clothing", items.map((i) => ({
		id: i.id,
		name: i.name,
		image: i.image,
		variation: (i.data.variation_name as string | null) ?? null,
		internalId: (i.data.internalId as number | null) ?? null,
	})));
	return items;
}

// ── Photos + Posters ─────────────────────────────────────────────────────

interface NPPhotoVariation {
	variation: string;
	pattern: string;
	image_url: string;
}
interface NPPhoto {
	url: string;
	name: string;
	category: "Photos" | "Posters";
	hha_base?: number;
	sell?: number;
	customizable?: boolean;
	custom_kits?: number;
	custom_body_part?: string;
	interactable?: boolean;
	version_added?: string;
	unlocked?: boolean;
	grid_width?: number;
	grid_length?: number;
	availability?: NookipediaAvailability[];
	buy?: Array<{ price?: number; currency?: string }>;
	variations?: NPPhotoVariation[];
}

/** Extract the villager name from an item like "Ace's photo". Returns the
 *  villager ID (via resolver) or null. */
function villagerIdFromBromideName(name: string): string | null {
	const m = name.match(/^(.+?)(?:'s| s)\s+(?:photo|poster)$/i);
	if (!m) return null;
	const ref = sharedResolver().resolveByName({
		sourceCategory: "photo",
		sourceId: "",
		sourceName: name,
		field: "villager",
		targetCategory: "villager",
		targetName: m[1],
	});
	// Note: this fires before villagers are registered; we'll wire it up
	// differently below.
	return ref.id;
}

export function importPhotosAndPosters(): ImportedItem[] {
	const photoRows = readSheet("Photos");
	const posterRows = readSheet("Posters");
	const np = loadNookipedia<NPPhoto[]>("photos");
	const byCatName = new Map<string, NPPhoto>();
	for (const p of np) byCatName.set(`${p.category}|${norm(p.name)}`, p);

	const items: ImportedItem[] = [];

	const processFamily = (
		category: "photo" | "poster",
		npCategory: "Photos" | "Posters",
		families: Array<{ key: string; internalId: number | null; rows: Record<string, unknown>[] }>,
	) => {
		for (const family of families) {
			const name = toStr(family.rows[0].Name) ?? "";
			const context = `${category} › ${name}`;
			const match = byCatName.get(`${npCategory}|${norm(name)}`) ?? null;
			const row = family.rows[0];
			const catalog = parseEnum("Catalog", row.Catalog, context);
			const customizable = match?.customizable ?? toBool(row.Customize) ?? false;

			if (customizable || category === "photo") {
				// Photos (framed) are customizable → one entry with variations[].
				const internalId = family.internalId;
				const id = makeId(category, internalId, name);
				const variations = buildVariations(undefined, family.rows).map((v, i) => {
					const npv = match?.variations?.[i];
					return {
						...v,
						image_url: toStr(npv?.image_url) ?? v.image_url,
					};
				});
				items.push({
					id,
					category,
					name,
					image: imageKey(row.Filename),
					data: {
						internalId,
						uniqueEntryId: toStr(row["Unique Entry ID"]),
						filename: toStr(row.Filename),
						wiki_url: match?.url || wikiUrl(name),
						version_added: toStr(match?.version_added ?? row["Version Added"]),
						unlocked: match?.unlocked ?? (toBool(row["Unlocked?"]) ?? true),
						sell_price: toInt(match?.sell ?? row.Sell),
						buy: parseBuy({ sheetBuy: row.Buy, exchangePrice: row["Exchange Price"], exchangeCurrency: row["Exchange Currency"], nookipediaBuy: match?.buy ?? null }, context),
						hha_base: toInt(match?.hha_base ?? row["HHA Base Points"]),
						customizable,
						custom_kits: toInt(match?.custom_kits ?? row["Kit Cost"]),
						custom_body_part: toStr(match?.custom_body_part ?? row["Body Title"]),
						grid_width: toInt(match?.grid_width),
						grid_length: toInt(match?.grid_length),
						availability: normalizeAvailability(match?.availability),
						variations,
						interactable: match?.interactable ?? null,
						catalog,
						colors: parseColors(row),
						size: toSize(row.Size),
						season_event: parseEvents(row["Season/Event"]),
						season_event_exclusive: toBool(row["Season/Event Exclusive"]),
					},
				});
			} else {
				// Posters (non-customizable) → one item per xlsx row.
				for (const row of family.rows) {
					const internalId = toInt(row["Internal ID"]);
					const id = makeId(category, internalId, toStr(row.Name) ?? "");
					const cat = parseEnum("Catalog", row.Catalog, context);
					items.push({
						id,
						category,
						name: toStr(row.Name) ?? "",
						image: imageKey(row.Filename),
						data: {
							internalId,
							uniqueEntryId: toStr(row["Unique Entry ID"]),
							filename: toStr(row.Filename),
							wiki_url: match?.url || wikiUrl(toStr(row.Name) ?? ""),
							version_added: toStr(row["Version Added"]),
							unlocked: toBool(row["Unlocked?"]) ?? true,
							sell_price: toInt(row.Sell),
							buy: parseBuy({ sheetBuy: row.Buy }, context),
							hha_base: toInt(row["HHA Base Points"]),
							customizable: false,
							catalog: cat,
							colors: parseColors(row),
							size: toSize(row.Size),
							source: toStr(row.Source),
							source_notes: toStr(row["Source Notes"]),
							season_event: parseEvents(row["Season/Event"]),
							season_event_exclusive: toBool(row["Season/Event Exclusive"]),
						},
					});
				}
			}
		}
	};

	processFamily("photo", "Photos", groupByInternalId(photoRows));
	processFamily("poster", "Posters", groupByInternalId(posterRows));

	// Back-link villager bromides — emit `villager_link` tag where the name
	// maps to a villager. Requires villagers to be registered; we resolve
	// lazily after villagers build.
	const resolver = sharedResolver();
	resolver.registerCategory("photo", items.filter((i) => i.category === "photo").map((i) => ({
		id: i.id,
		name: i.name,
		image: i.image,
		internalId: (i.data.internalId as number | null) ?? null,
	})));
	resolver.registerCategory("poster", items.filter((i) => i.category === "poster").map((i) => ({
		id: i.id,
		name: i.name,
		image: i.image,
		internalId: (i.data.internalId as number | null) ?? null,
	})));
	return items;
}

// ── Villagers ────────────────────────────────────────────────────────────

const MONTHS: Record<string, number> = {
	january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
	july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

interface NPVillager {
	name: string;
	url: string;
	sign: string;
	birthday_month: string;
	birthday_day: string;
	species: string;
	personality: string;
	gender: string;
	title_color: string;
	text_color: string;
	nh_details: {
		image_url: string;
		photo_url: string;
		icon_url: string;
		quote: string;
		"sub-personality": string;
		catchphrase: string;
		clothing: string;
		clothing_variation: string;
		fav_styles: string[];
		fav_colors: string[];
		hobby: string;
		house_interior_url: string;
		house_exterior_url: string;
		house_wallpaper: string;
		house_flooring: string;
		house_music: string;
		house_music_note: string;
		umbrella: string;
	} | null;
}

/** Load the Paradise Planning sheet once, keyed by villager name. */
let _paradiseCache: Map<string, Record<string, unknown>> | null = null;
function loadParadise(): Map<string, Record<string, unknown>> {
	if (_paradiseCache) return _paradiseCache;
	const rows = readSheet("Paradise Planning");
	const map = new Map<string, Record<string, unknown>>();
	for (const row of rows) {
		const name = toStr(row.Name);
		if (!name) continue;
		map.set(norm(name), row);
	}
	_paradiseCache = map;
	return map;
}

export function importVillagers(): ImportedItem[] {
	const rows = readSheet("Villagers");
	const np = loadNookipedia<NPVillager[]>("villagers");
	const byName = new Map<string, NPVillager>();
	for (const v of np) if (v.nh_details) byName.set(norm(v.name), v);
	const paradise = loadParadise();
	const resolver = sharedResolver();

	const items: ImportedItem[] = [];
	const missing: string[] = [];

	for (const row of rows) {
		const name = toStr(row.Name);
		if (!name) continue;
		const match = byName.get(norm(name));
		if (!match || !match.nh_details) {
			missing.push(name);
			continue;
		}
		const nd = match.nh_details;
		const context = `villager › ${name}`;
		const uniqueId = toStr(row["Unique Entry ID"]);
		const id = makeId("villager", uniqueId, name);
		const birthMonth = MONTHS[match.birthday_month?.toLowerCase()] ?? null;
		const birthDay = match.birthday_day ? Number.parseInt(match.birthday_day, 10) : null;

		const styles = (nd.fav_styles ?? []).map((s) => parseEnum("Style", s, context)).filter((n): n is number => n !== null);

		const favSong = resolver.resolveByName({
			sourceCategory: "villager", sourceId: id, sourceName: name, field: "favorite_song",
			targetCategory: "song",
			targetName: toStr(row["Favorite Song"]) ?? "",
		});
		const houseMusic = resolver.resolveByName({
			sourceCategory: "villager", sourceId: id, sourceName: name, field: "house.music",
			targetCategory: "song", targetName: toStr(nd.house_music) ?? "",
		});
		const houseWallpaper = resolver.resolveByName({
			sourceCategory: "villager", sourceId: id, sourceName: name, field: "house.wallpaper",
			targetCategory: "wallpaper", targetName: toStr(nd.house_wallpaper) ?? "",
		});
		const houseFlooring = resolver.resolveByName({
			sourceCategory: "villager", sourceId: id, sourceName: name, field: "house.flooring",
			targetCategory: "flooring", targetName: toStr(nd.house_flooring) ?? "",
		});
		const defaultClothing = resolver.resolveByName({
			sourceCategory: "villager", sourceId: id, sourceName: name, field: "default_clothing",
			targetCategory: "clothing",
			targetName: toStr(nd.clothing) ?? "",
			targetVariation: toStr(nd.clothing_variation),
		});
		const umbrella = resolver.resolveByName({
			sourceCategory: "villager", sourceId: id, sourceName: name, field: "umbrella",
			targetCategory: "clothing", targetName: toStr(nd.umbrella) ?? "",
		});

		// Photo/poster: keyed by constructed name ("Ace's photo").
		const photoRef = resolver.resolveByName({
			sourceCategory: "villager", sourceId: id, sourceName: name, field: "photo",
			targetCategory: "photo", targetName: `${name}'s photo`,
		});
		const posterRef = resolver.resolveByName({
			sourceCategory: "villager", sourceId: id, sourceName: name, field: "poster",
			targetCategory: "poster", targetName: `${name}'s poster`,
		});

		// Paradise Planning — optional.
		const paradiseRow = paradise.get(norm(name));
		let paradiseData: {
			request: string | null;
			thought_bubble: string | null;
			song: ItemRef | null;
			furniture: ItemRef[];
		} | null = null;
		if (paradiseRow) {
			const songName = toStr(paradiseRow.Song);
			const paradiseSong = songName
				? resolver.resolveByName({
					sourceCategory: "villager", sourceId: id, sourceName: name, field: "paradise.song",
					targetCategory: "song", targetName: songName,
				})
				: null;
			const idList = toStr(paradiseRow["Furniture List"])?.split(";").map((s) => s.trim()).filter(Boolean) ?? [];
			const nameList = toStr(paradiseRow["Furniture Name List"])?.split(";").map((s) => s.trim()) ?? [];
			const furniture: ItemRef[] = [];
			// Paradise HHP requests span many categories (furniture, tools,
			// clothing, photos, art, materials, recipes, …). Try each in
			// order until we find a match; fall back to the name-list entry
			// as plain text if nothing resolves.
			const paradiseCandidates = [
				"furniture",
				"interior_structure",
				"tool",
				"fence",
				"gyroid",
				"photo",
				"poster",
				"art",
				"clothing",
				"recipe",
				"material",
				"plant",
			];
			for (let i = 0; i < idList.length; i++) {
				const iid = Number.parseInt(idList[i], 10);
				const fallbackName = nameList[i] ?? "";
				let resolved: ItemRef | null = null;
				if (Number.isFinite(iid)) {
					for (const cat of paradiseCandidates) {
						const tryRef = resolver.resolveByInternalId({
							sourceCategory: "villager", sourceId: id, sourceName: name,
							field: "paradise.furniture", targetCategory: cat, internalId: iid,
							silent: true,
						});
						if (tryRef) {
							resolved = { ...tryRef, name: fallbackName || tryRef.name };
							break;
						}
					}
				}
				if (!resolved && fallbackName) {
					for (const cat of paradiseCandidates) {
						const ref = resolver.resolveByName({
							sourceCategory: "villager", sourceId: id, sourceName: name,
							field: "paradise.furniture", targetCategory: cat, targetName: fallbackName,
							silent: true,
						});
						if (ref.id) {
							resolved = ref;
							break;
						}
					}
				}
				if (!resolved) {
					// Record a single miss after all probes fail — no point
					// flagging each of the 11 category attempts.
					resolver.resolveByName({
						sourceCategory: "villager", sourceId: id, sourceName: name,
						field: "paradise.furniture", targetCategory: "(any)",
						targetName: fallbackName || `internalId=${iid}`,
					});
				}
				furniture.push(resolved ?? { id: null, name: fallbackName, image: null });
			}
			paradiseData = {
				request: toStr(paradiseRow.Request),
				thought_bubble: toStr(paradiseRow["Thought bubble"]),
				song: paradiseSong,
				furniture,
			};
		}

		items.push({
			id,
			category: "villager",
			name: match.name,
			image: imageKey(row.Filename),
			data: {
				internalId: null,
				uniqueEntryId: uniqueId,
				filename: toStr(row.Filename),
				wiki_url: match.url || wikiUrl(name),
				version_added: toStr(row["Version Added"]),
				unlocked: true,
				species: toStr(match.species),
				gender: parseEnum("VillagerGender", match.gender, context),
				personality: parseEnum("Personality", match.personality, context),
				subtype: parseEnum("VillagerSubtype", nd["sub-personality"], context),
				hobby: parseEnum("Hobby", nd.hobby, context),
				sign: toStr(match.sign),
				birthday: birthMonth && birthDay ? { month: birthMonth, day: birthDay } : null,
				catchphrase: toStr(nd.catchphrase),
				favorite_saying: toStr(nd.quote),
				favorite_song: favSong,
				styles,
				colors: nd.fav_colors ?? [],
				name_color: toHexColor(match.text_color),
				bubble_color: toHexColor(match.title_color),
				default_clothing: defaultClothing,
				umbrella,
				photo: photoRef,
				poster: posterRef,
				house: {
					wallpaper: houseWallpaper,
					flooring: houseFlooring,
					music: houseMusic,
					music_note: toStr(nd.house_music_note),
					interior_url: toStr(nd.house_interior_url),
					exterior_url: toStr(nd.house_exterior_url),
				},
				images: { full: toStr(nd.image_url) },
				paradise: paradiseData,
			},
		});
	}

	if (missing.length) {
		console.error(`[import-nookipedia] ${missing.length} villagers unmatched in Nookipedia:`, missing);
	}
	return items;
}

// ── Orchestration ────────────────────────────────────────────────────────

const NOOKIPEDIA_BUILDERS: Array<[string, () => ImportedItem[]]> = [
	// No outbound refs — run first so they're fully built before villagers query.
	["Bugs", importBugs],
	["Fish", importFish],
	["Sea creatures", importSeaCreatures],
	["Art", importArt],
	["Fossils", importFossils],
	// Dependencies of villagers — register with resolver as they build.
	["Gyroids", importGyroids],
	["Tools+Fences", importTools],
	["Interior", importInteriors],
	["Furniture", importFurniture],
	["Clothing", importClothing],
	["Photos+Posters", importPhotosAndPosters],
	// Recipes resolve materials (plants/materials from misc) and their
	// crafted item (furniture/interior/tools/etc.) — run after all of
	// those categories are registered.
	["Recipes", importRecipes],
	// Villagers last — all cross-ref targets are registered by now.
	["Villagers", importVillagers],
];

/** Flat list of every Nookipedia-sourced item. Called by build-data.ts AFTER
 *  collectibles (songs/reactions) have been built and registered, so the
 *  resolver can map villager → song references.
 *
 *  Each builder's output is registered with the shared resolver as soon as
 *  it's produced — cross-refs can then target ANY catalog category, which
 *  is important for Paradise Planning (furniture list entries span tools,
 *  art, clothing, etc.). Villagers run last so every target is ready. */
export function buildAllNookipediaItems(): ImportedItem[] {
	const resolver = sharedResolver();
	const out: ImportedItem[] = [];
	for (const [, build] of NOOKIPEDIA_BUILDERS) {
		const batch = build();
		// Group by category so we register each bucket under its own key.
		const byCat = new Map<string, ImportedItem[]>();
		for (const item of batch) {
			const list = byCat.get(item.category) ?? [];
			list.push(item);
			byCat.set(item.category, list);
		}
		for (const [cat, items] of byCat) {
			resolver.registerCategory(
				cat,
				items.map((i) => ({
					id: i.id,
					name: i.name,
					image: i.image,
					variation: (i.data.variation_name as string | null) ?? null,
					internalId: (i.data.internalId as number | null) ?? null,
				})),
			);
		}
		out.push(...batch);
	}
	return out;
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
	// When run standalone (legacy `pnpm db:seed` path), we don't have
	// songs/reactions registered. Cross-refs will log as unresolved —
	// that's expected; the full pipeline runs via build-data.ts instead.
	for (const [label, build] of NOOKIPEDIA_BUILDERS) {
		const itemsForCat = build();
		console.log(`-- ${label} (Nookipedia-enriched): ${itemsForCat.length}`);
		console.log(generateSQL(itemsForCat));
	}
}
