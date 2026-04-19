/** Plants + Materials — the Other sheet split by `Tag` column, enriched
 *  with Nookipedia's /nh/items endpoint.
 *
 *  Other rows tagged "Plants" become the `plant` category (trees, flowers,
 *  saplings, bushes, crops, mushrooms). Everything else becomes `material`
 *  (acorn, shell, fruit, misc consumables). The Nookipedia items.json
 *  carries additional fields like `material_type`, `material_seasonality`,
 *  and `edible` that the xlsx doesn't expose.
 */

import { fileURLToPath } from "node:url";
import {
	enumKey,
	generateSQL,
	type ImportedItem,
	loadNookipedia,
	makeId,
	parseBuy,
	parseColors,
	parseEnum,
	parseEvents,
	parseImageFormula,
	parseSources,
	readSheet,
	sharedResolver,
	toBool,
	toInt,
	toStr,
} from "./lib";

interface NPItem {
	url: string;
	name: string;
	image_url?: string;
	stack?: number;
	hha_base?: number;
	sell?: number;
	is_fence?: boolean;
	material_type?: string;
	material_seasonality?: string;
	material_sort?: number;
	material_name_sort?: number;
	material_seasonality_sort?: number;
	edible?: boolean;
	plant_type?: string;
	version_added?: string;
	unlocked?: boolean;
	notes?: string;
	availability?: Array<{ from: string; note?: string }>;
	buy?: Array<{ price?: number; currency?: string }>;
}

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// ── Plant classification heuristics ─────────────────────────────────────

/** Species of flowers the game ships. Order matters for name matching —
 *  check longest strings first ("lily of the valley" before "lily"). */
const FLOWER_SPECIES = [
	"lily of the valley",
	"tea olive",
	"windflower",
	"hyacinth",
	"hydrangea",
	"plumeria",
	"camellia",
	"hibiscus",
	"azalea",
	"cosmos",
	"pansy",
	"tulip",
	"lily",
	"rose",
	"mum",
];

const FRUIT_NAMES = new Set(["apple", "peach", "orange", "pear", "cherry", "coconut"]);
const CROP_NAMES = new Set(["carrot", "potato", "pumpkin", "sugarcane", "tomato", "wheat"]);
const MUSHROOM_SUFFIX = "mushroom";
const BUSH_SUFFIX = "bush";
const TREE_SUFFIX = "tree";
const SAPLING_SUFFIX = "sapling";

interface PlantClassification {
	plant_type: string;
	species: string | null;
	is_hybrid: boolean | null;
	plant_state: string | null;
}

function classifyPlant(name: string): PlantClassification {
	const lower = name.toLowerCase();

	// Mushrooms
	if (lower.endsWith(` ${MUSHROOM_SUFFIX}`) || lower === MUSHROOM_SUFFIX) {
		return { plant_type: "mushroom", species: null, is_hybrid: null, plant_state: null };
	}
	// Weeds
	if (lower.includes("weed")) {
		return { plant_type: "weed", species: null, is_hybrid: null, plant_state: null };
	}
	// Saplings
	if (lower.endsWith(` ${SAPLING_SUFFIX}`) || lower === SAPLING_SUFFIX || lower === "bamboo shoot") {
		return { plant_type: "sapling", species: null, is_hybrid: null, plant_state: null };
	}
	// Trees
	if (lower.endsWith(` ${TREE_SUFFIX}`)) {
		return { plant_type: "tree", species: null, is_hybrid: null, plant_state: null };
	}
	// Bushes and bush starts
	if (lower.endsWith(` ${BUSH_SUFFIX}`)) {
		return { plant_type: "bush", species: null, is_hybrid: null, plant_state: "grown" };
	}
	if (lower.endsWith(" start")) {
		// Could be a bush start or a crop start.
		const root = lower.replace(/ start$/, "");
		if (CROP_NAMES.has(root) || root.endsWith("pumpkin")) {
			return { plant_type: "crop", species: null, is_hybrid: null, plant_state: "seedling" };
		}
		return { plant_type: "bush", species: null, is_hybrid: null, plant_state: "seedling" };
	}
	// Ripe crops — in-ground, ready to harvest
	if (lower.startsWith("ripe ") && lower.endsWith(" plant")) {
		return { plant_type: "crop", species: null, is_hybrid: null, plant_state: "ripe" };
	}
	// Plain fruits / crops — harvested inventory items
	if (FRUIT_NAMES.has(lower)) {
		return { plant_type: "fruit", species: null, is_hybrid: null, plant_state: null };
	}
	if (CROP_NAMES.has(lower) || lower === "seed potato") {
		return { plant_type: "crop", species: null, is_hybrid: null, plant_state: lower === "seed potato" ? "seed" : "harvested" };
	}
	if (/^(green|orange|yellow|white) pumpkin$/.test(lower)) {
		return { plant_type: "crop", species: null, is_hybrid: null, plant_state: "harvested" };
	}

	// Flowers — detect species by trailing/middle word.
	for (const sp of FLOWER_SPECIES) {
		if (lower.includes(sp)) {
			const species = sp
				.split(" ")
				.map((w) => w[0].toUpperCase() + w.slice(1))
				.join(" ");
			let plant_state: string | null = null;
			if (lower.endsWith(" plant")) plant_state = "grown";      // in-ground flower
			else if (lower.endsWith(" bag")) plant_state = "seed_bag"; // seed packet
			else plant_state = "cut";                                  // bloom, picked/displayed
			return { plant_type: "flower", species, is_hybrid: null, plant_state };
		}
	}

	return { plant_type: "other", species: null, is_hybrid: null, plant_state: null };
}

/** Whether a classified item is a living/growing plant (belongs in the
 *  `plant` category). Everything else classified from the Plants tag —
 *  harvested fruits, picked flowers, seed bags, harvested crops, mushrooms,
 *  weeds — is really a material/food item. */
function classificationIsPlant(cls: PlantClassification): boolean {
	switch (cls.plant_type) {
		case "tree":
		case "sapling":
			return true;
		case "bush":
			// Both grown bushes and bush starts live in the ground.
			return true;
		case "flower":
			// Only the in-ground potted form (`*-rose plant`) is a living plant.
			// Cut flowers and seed bags are inventory items.
			return cls.plant_state === "grown";
		case "crop":
			// Crop starts (seedlings) and ripe-in-ground plants are growing.
			// Plain harvested items (`carrot`, `wheat`, `seed potato`) are food.
			return cls.plant_state === "seedling" || cls.plant_state === "ripe";
		case "fruit":
		case "mushroom":
		case "weed":
		case "other":
			return false;
		default:
			return false;
	}
}

/** Resolve an Other-sheet row's CDN image by reading the IMAGE() formula
 *  URLs from the xlsx rather than guessing from the filename prefix.
 *  Prefers the Storage image (furniture/gardening form), then falls back
 *  to the Inventory image (menu/shop form) when Storage is "NA" (e.g.
 *  tool permits that reuse a generic Helmet icon). Returns a path-qualified
 *  key like `GardeningIcon/PltApple4` or `MenuIcon/Apple` when available,
 *  or a bare filename when no formula was present (caller applies the
 *  category default). */
function resolveImage(row: Record<string, unknown>): { image: string | null; filename: string | null } {
	const storage = parseImageFormula(toStr(row["Storage Image"]));
	if (storage) return { image: storage.key, filename: storage.filename };
	const inventory = parseImageFormula(toStr(row["Inventory Image"]));
	if (inventory) return { image: inventory.key, filename: inventory.filename };
	const fallback = toStr(row["Storage Filename"]) ?? toStr(row["Inventory Filename"]);
	return { image: fallback, filename: fallback };
}

// ── Importer ─────────────────────────────────────────────────────────────

export function buildMiscellaneous(): { plants: ImportedItem[]; materials: ImportedItem[] } {
	const rows = readSheet("Other");
	const np = loadNookipedia<NPItem[]>("items");
	const npByName = new Map<string, NPItem>();
	for (const item of np) npByName.set(norm(item.name), item);

	const plants: ImportedItem[] = [];
	const materials: ImportedItem[] = [];

	for (const row of rows) {
		const name = toStr(row.Name);
		if (!name) continue;
		const tag = toStr(row.Tag);

		// Tag="Plants" includes harvested items (apple, mushrooms, cut flowers,
		// weeds) alongside actual growing plants. Reclassify so the `plant`
		// category only contains living, growable things. Everything else —
		// including every non-Plants tag — lands in `material`.
		const cls = tag === "Plants" ? classifyPlant(name) : null;
		const isPlant = cls ? classificationIsPlant(cls) : false;
		const category = isPlant ? "plant" : "material";
		const context = `${category} › ${name}`;
		const npMatch = npByName.get(norm(name));
		const internalId = toInt(row["Internal ID"]);
		const id = makeId(category, internalId, name);

		const sources = parseSources(row.Source);
		const seasonEvents = parseEvents(row["Season/Event"]);
		const colors = parseColors(row);
		const catalog: number | null = null; // Other sheet has no Catalog column

		const availability: Array<{ from: string; note: string | null }> = (npMatch?.availability ?? []).map((a) => ({
			from: a.from,
			note: toStr(a.note),
		}));

		// Nookipedia's `material_seasonality` sometimes carries an event name
		// ("Festivale", "Halloween", etc.) instead of a season. Keep seasons
		// as enum codes and stash events separately so neither gets lost.
		const seasonalityRaw = toStr(npMatch?.material_seasonality);
		const seasonalitySeasons = new Set(["Spring", "Summer", "Fall", "Autumn", "Winter", "All Year"]);
		const materialSeasonality = seasonalityRaw && seasonalitySeasons.has(seasonalityRaw)
			? parseEnum("Season", seasonalityRaw, context)
			: null;
		const materialEvent = seasonalityRaw && !seasonalitySeasons.has(seasonalityRaw)
			? seasonalityRaw
			: null;

		// Image subdir + filename come from the IMAGE() formulas on the
		// Storage/Inventory Image columns (the Filename columns only carry
		// the bare stem, which loses the subdir — e.g. plant storage icons
		// live under GardeningIcon, not FtrIcon). resolveImage returns a
		// path-qualified key so the category default can't override it.
		const resolved = resolveImage(row);
		const rawFilename = resolved.filename;

		if (isPlant && cls) {
			plants.push({
				id,
				category,
				name,
				image: resolved.image,
				data: {
					internalId,
					uniqueEntryId: toStr(row["Unique Entry ID"]),
					filename: rawFilename,
					wiki_url: npMatch?.url ?? null,
					version_added: toStr(npMatch?.version_added ?? row["Version Added"]),
					unlocked: npMatch?.unlocked ?? (toBool(row["Unlocked?"]) ?? true),
					stack_size: toInt(npMatch?.stack ?? row["Stack Size"]),
					food_power: toInt(row["Food Power"]),
					source: sources,
					source_notes: toStr(row["Source Notes"]),
					season_event: seasonEvents,
					season_event_exclusive: toBool(row["Season/Event Exclusive"]),
					hha_base: toInt(npMatch?.hha_base ?? row["HHA Base Points"]),
					catalog,
					sell_price: toInt(npMatch?.sell ?? row.Sell),
					buy: parseBuy({ sheetBuy: row.Buy, exchangePrice: row["Exchange Price"], exchangeCurrency: row["Exchange Currency"], nookipediaBuy: npMatch?.buy ?? null }, context),
					colors,
					tag,
					material_type: toStr(npMatch?.material_type),
					material_seasonality: materialSeasonality,
					material_event: materialEvent,
					edible: npMatch?.edible ?? null,
					inventory_filename: toStr(row["Inventory Filename"]),
					storage_filename: toStr(row["Storage Filename"]),
					availability,
					plant_type: cls.plant_type,
					species: cls.species,
					is_hybrid: cls.is_hybrid,
					plant_state: cls.plant_state,
				},
			});
		} else {
			materials.push({
				id,
				category,
				name,
				image: resolved.image,
				data: {
					internalId,
					uniqueEntryId: toStr(row["Unique Entry ID"]),
					// Preserve plant classification on reclassified rows
					// (fruits, mushrooms, cut flowers, etc.) so the tag
					// schema can still surface plant_type/species/plant_state
					// filters for food items.
					plant_type: cls?.plant_type ?? null,
					species: cls?.species ?? null,
					plant_state: cls?.plant_state ?? null,
					filename: rawFilename,
					wiki_url: npMatch?.url ?? null,
					version_added: toStr(npMatch?.version_added ?? row["Version Added"]),
					unlocked: npMatch?.unlocked ?? (toBool(row["Unlocked?"]) ?? true),
					stack_size: toInt(npMatch?.stack ?? row["Stack Size"]),
					food_power: toInt(row["Food Power"]),
					source: sources,
					source_notes: toStr(row["Source Notes"]),
					season_event: seasonEvents,
					season_event_exclusive: toBool(row["Season/Event Exclusive"]),
					hha_base: toInt(npMatch?.hha_base ?? row["HHA Base Points"]),
					catalog,
					sell_price: toInt(npMatch?.sell ?? row.Sell),
					buy: parseBuy({ sheetBuy: row.Buy, exchangePrice: row["Exchange Price"], exchangeCurrency: row["Exchange Currency"], nookipediaBuy: npMatch?.buy ?? null }, context),
					colors,
					tag,
					material_type: toStr(npMatch?.material_type),
					material_seasonality: materialSeasonality,
					material_event: materialEvent,
					edible: npMatch?.edible ?? null,
					inventory_filename: toStr(row["Inventory Filename"]),
					storage_filename: toStr(row["Storage Filename"]),
					availability,
				},
			});
		}
	}

	return { plants, materials };
}

export function buildAllMiscellaneous(): ImportedItem[] {
	const { plants, materials } = buildMiscellaneous();
	const resolver = sharedResolver();
	resolver.registerCategory("plant", plants.map((i) => ({
		id: i.id, name: i.name, image: i.image,
		internalId: (i.data.internalId as number | null) ?? null,
	})));
	resolver.registerCategory("material", materials.map((i) => ({
		id: i.id, name: i.name, image: i.image,
		internalId: (i.data.internalId as number | null) ?? null,
	})));
	return [...plants, ...materials];
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
	const { plants, materials } = buildMiscellaneous();
	console.log(`-- Misc: ${plants.length} plants, ${materials.length} materials`);
	console.log(generateSQL([...plants, ...materials]));
}
