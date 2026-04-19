/** Declarative tag schema — single source of truth for every filterable
 *  "tag" kind across every item category. Used by:
 *
 *    - `ItemSearchIndex.indexItem` (derives tags from `item.data` on load)
 *    - `TagFilterPanel.vue`        (labels, hidden kinds, boolean config)
 *    - the `kind:value` search operator (via the derived index)
 *
 *  The emitted JSON catalog no longer carries a `tags` array — everything
 *  flows through the rules here. Enum kinds store the numeric value on
 *  `data` and derive the string label on the fly, so there's exactly one
 *  representation of every piece of reference data.
 */

import { enumKey } from "./enums";
import type { GameItem, ItemCategory } from "./types";

// ── Rule types ──────────────────────────────────────────────────────────

/** One rule that derives tag values for a single kind from an item. */
export type TagRule =
	/** Copy a scalar string field verbatim: `field` → one tag. */
	| { kind: string; field: string }
	/** Fan out an array of primitive values: `field[]` → N tags. */
	| { kind: string; field: string; each: true }
	/** Translate a numeric enum field to its canonical key via `enums.ts`. */
	| { kind: string; field: string; enum: string }
	/** Boolean field — emits `trueValue` (default "yes") when truthy. Paired
	 *  with `boolean` meta for tri-state checkbox rendering. */
	| { kind: string; field: string; boolean: true; trueValue?: string }
	/** Escape hatch — any custom derivation (array-of-object extraction,
	 *  cross-field logic, etc.). Return `null`/`undefined`/empty to skip. */
	| { kind: string; derive: (item: GameItem) => string | string[] | null | undefined };

/** Presentation metadata for a tag kind. */
export interface TagKindMeta {
	/** Human-readable label shown in the filter UI. Falls back to a title-cased
	 *  version of the kind when omitted. */
	label?: string;
	/** Hide this kind from the filter UI entirely (still indexed). */
	hidden?: boolean;
	/** Render as a tri-state checkbox (include / exclude / any) instead of
	 *  a pill list. Used for boolean predicates like `has_fake`. */
	boolean?: {
		trueValue: string;
		label: string;
		indeterminateTooltip: string;
		includeTooltip: string;
		excludeTooltip: string;
	};
	/** Values in this kind are item IDs; resolve to items from the named
	 *  category for display (name + icon). */
	itemRefCategory?: ItemCategory;
	/** Optional transform for how raw tag values should render in the UI.
	 *  Runs before the default normalization, so returning a pre-formatted
	 *  string (e.g. "For Sale") bypasses underscore/title-case handling. */
	formatValue?: (value: string) => string;
}

export interface CategorySchema {
	rules: TagRule[];
	kinds?: Record<string, TagKindMeta>;
}

// ── Shared building blocks ──────────────────────────────────────────────

const VERSION: TagRule = { kind: "version", field: "version_added" };
const COLOR: TagRule = { kind: "color", field: "colors", each: true };
const CATALOG: TagRule = { kind: "catalog", field: "catalog", enum: "Catalog" };
const THEMES: TagRule = { kind: "theme", field: "themes", each: true };
const SERIES: TagRule = { kind: "series", field: "item_series" };
const SET: TagRule = { kind: "set", field: "item_set" };
const EVENT: TagRule = { kind: "event", field: "season_event", each: true };

/** Extract `from` values out of the `availability: [{from, note}]` shape
 *  used by every Nookipedia-enriched category. */
const SOURCE_FROM_AVAILABILITY: TagRule = {
	kind: "source",
	derive: (item) => {
		const avail = (item.data as { availability?: Array<{ from?: string }> } | null)?.availability;
		if (!Array.isArray(avail)) return null;
		return avail.map((a) => a.from).filter((v): v is string => !!v);
	},
};

// ── Per-category schemas ────────────────────────────────────────────────

const FURNITURE_LIKE_RULES: TagRule[] = [
	COLOR,
	THEMES,
	{ kind: "function", field: "functions", each: true },
	SERIES,
	SET,
	SOURCE_FROM_AVAILABILITY,
	EVENT,
	CATALOG,
	VERSION,
];

const INTERIOR_RULES: TagRule[] = [
	COLOR,
	THEMES,
	SERIES,
	SET,
	SOURCE_FROM_AVAILABILITY,
	EVENT,
	CATALOG,
	VERSION,
];

const CRITTER_COMMON: TagRule[] = [COLOR, VERSION, { kind: "unlock_after", field: "total_catch" }];

export const CATEGORY_SCHEMAS: Record<ItemCategory, CategorySchema> = {
	villager: {
		rules: [
			{ kind: "species", field: "species" },
			{ kind: "personality", field: "personality", enum: "Personality" },
			{ kind: "gender", field: "gender", enum: "VillagerGender" },
			{ kind: "hobby", field: "hobby", enum: "Hobby" },
			{
				kind: "style",
				derive: (item) => {
					const styles = (item.data as { styles?: number[] } | null)?.styles;
					if (!Array.isArray(styles)) return null;
					return styles.map((s) => enumKey("Style", s)).filter((v): v is string => !!v);
				},
			},
			COLOR,
			VERSION,
		],
	},

	special_npc: {
		rules: [
			{ kind: "gender", field: "gender", enum: "VillagerGender" },
			{ kind: "hobby", field: "hobby", enum: "Hobby" },
			VERSION,
		],
	},

	bug: {
		rules: [
			...CRITTER_COMMON,
			//{ kind: "location", field: "location" },
			{ kind: "weather", field: "weather", enum: "Weather" },
		],
	},

	fish: {
		rules: [
			...CRITTER_COMMON,
			{ kind: "location", field: "location" },
			{ kind: "shadow", field: "shadow", enum: "Shadow" },
			{ kind: "difficulty", field: "catch_difficulty", enum: "CatchDifficulty" },
		],
	},

	sea_creature: {
		rules: [
			...CRITTER_COMMON,
			{ kind: "shadow", field: "shadow", enum: "Shadow" },
			{ kind: "movement", field: "shadow_movement", enum: "MovementSpeed" },
		],
	},

	fossil: {
		rules: [
			COLOR,
			{ kind: "fossil_group", field: "fossil_group" },
			CATALOG,
			VERSION,
		],
	},

	art: {
		rules: [
			COLOR,
			{ kind: "theme", field: "hha_concepts", each: true },
			{ kind: "art_type", field: "art_type", enum: "ArtType" },
			{ kind: "has_fake", field: "has_fake", boolean: true },
			CATALOG,
			VERSION,
		],
	},

	song: {
		rules: [
			COLOR,
			{ kind: "mood", field: "mood", enum: "Mood" },
			CATALOG,
			VERSION,
		],
	},

	recipe: {
		rules: [
			{
				kind: "crafted_item",
				derive: (item) => {
					const id = (item.data as { crafted_item_internal_id?: number | null } | null)?.crafted_item_internal_id;
					return id !== null && id !== undefined ? String(id) : null;
				},
			},
			EVENT,
			VERSION,
		],
	},

	gyroid: {
		rules: [COLOR, SOURCE_FROM_AVAILABILITY, EVENT, CATALOG, VERSION],
	},

	reaction: {
		rules: [
			{ kind: "source", field: "source", each: true },
			EVENT,
			VERSION,
		],
	},

	achievement: {
		rules: [VERSION],
	},

	furniture: { rules: FURNITURE_LIKE_RULES },
	interior_structure: { rules: FURNITURE_LIKE_RULES },
	tool: {
		rules: [COLOR, SOURCE_FROM_AVAILABILITY, EVENT, CATALOG, VERSION],
	},
	fence: {
		rules: [COLOR, SOURCE_FROM_AVAILABILITY, EVENT, CATALOG, VERSION],
	},
	photo: {
		rules: [COLOR, CATALOG, VERSION],
	},
	poster: {
		rules: [COLOR, CATALOG, VERSION],
	},

	wallpaper: { rules: INTERIOR_RULES },
	flooring: { rules: INTERIOR_RULES },
	rug: { rules: INTERIOR_RULES },

	clothing: {
		rules: [
			{
				kind: "style",
				derive: (item) => {
					const styles = (item.data as { styles?: number[] } | null)?.styles;
					if (!Array.isArray(styles)) return null;
					return styles.map((s) => enumKey("Style", s)).filter((v): v is string => !!v);
				},
			},
			{ kind: "label_theme", field: "label_themes", each: true },
			{ kind: "villager_wear", field: "vill_equip", boolean: true },
			COLOR,
			SOURCE_FROM_AVAILABILITY,
			EVENT,
			CATALOG,
			VERSION,
		],
	},

	plant: {
		rules: [
			COLOR,
			{ kind: "source", field: "source", each: true },
			EVENT,
			{ kind: "plant_type", field: "plant_type" },
			{ kind: "species", field: "species" },
			{ kind: "plant_state", field: "plant_state" },
			VERSION,
		],
	},

	material: {
		rules: [
			COLOR,
			{ kind: "source", field: "source", each: true },
			EVENT,
			{ kind: "material_type", field: "material_type" },
			{ kind: "tag", field: "tag" },
			{ kind: "plant_type", field: "plant_type" },
			{ kind: "species", field: "species" },
			{ kind: "plant_state", field: "plant_state" },
			VERSION,
		],
	},
};

// ── Presentation metadata ───────────────────────────────────────────────

/** Global kind meta. Merged into per-category overrides if any category
 *  ever needs to present the same kind differently (none today). */
export const KIND_META: Record<string, TagKindMeta> = {
	version: { label: "Version Added" },
	color: { label: "Color" },
	style: { label: "Style" },
	label_theme: { label: "Label Theme" },
	theme: { label: "Concept" },
	source: { label: "Source" },
	event: { label: "Event" },
	series: { label: "Series" },
	set: { label: "Set" },
	mood: { label: "Mood" },
	fossil_group: { label: "Fossil Group" },
	art_type: { label: "Art Type" },
	function: { label: "Function" },
	catalog: { label: "Catalog State" },
	plant_type: { label: "Plant Type" },
	plant_state: { label: "Plant State" },
	material_type: { label: "Material Type" },
	species: { label: "Species" },
	personality: { label: "Personality" },
	gender: { label: "Gender" },
	hobby: { label: "Hobby" },
	location: { label: "Location" },
	weather: { label: "Weather" },
	shadow: { label: "Shadow" },
	movement: { label: "Movement" },
	difficulty: { label: "Difficulty" },
	tag: { label: "Tag" },
	crafted_item: { hidden: true },
	villager_wear: {
		boolean: {
			trueValue: "yes",
			label: "Villagers Can Wear",
			indeterminateTooltip: "Villagers Can Wear: Any",
			includeTooltip: "Villagers Can Wear",
			excludeTooltip: "Villagers Cannot Wear"
		}
	},
	has_fake: {
		boolean: {
			trueValue: "yes",
			label: "Has Fake",
			indeterminateTooltip: "Has Fake: any",
			includeTooltip: "Has Fake: only forgeable",
			excludeTooltip: "Has Fake: only genuine",
		},
	},
};

// ── Derivation ──────────────────────────────────────────────────────────

export interface DerivedTag {
	kind: string;
	value: string;
}

/** Walk the category's rules and produce every tag an item carries.
 *  Values are returned in their original casing — the index lowercases
 *  them when it stores them, matching the prior hand-emitted behavior. */
export function deriveTags(item: GameItem): DerivedTag[] {
	const schema = CATEGORY_SCHEMAS[item.category as ItemCategory];
	if (!schema) return [];
	const data = (item.data ?? {}) as Record<string, unknown>;
	const out: DerivedTag[] = [];

	for (const rule of schema.rules) {
		if ("derive" in rule) {
			const v = rule.derive(item);
			pushValues(out, rule.kind, v);
			continue;
		}

		const raw = data[rule.field];

		if ("boolean" in rule) {
			if (raw) out.push({ kind: rule.kind, value: rule.trueValue ?? "yes" });
			continue;
		}

		if ("enum" in rule) {
			if (typeof raw === "number") {
				const k = enumKey(rule.enum, raw);
				if (k) out.push({ kind: rule.kind, value: k });
			}
			continue;
		}

		if ("each" in rule) {
			if (Array.isArray(raw)) {
				for (const v of raw) {
					if (v !== null && v !== undefined && v !== "") {
						out.push({ kind: rule.kind, value: String(v) });
					}
				}
			}
			continue;
		}

		if (raw !== null && raw !== undefined && raw !== "") {
			out.push({ kind: rule.kind, value: String(raw) });
		}
	}
	return out;
}

function pushValues(
	out: DerivedTag[],
	kind: string,
	v: string | string[] | null | undefined,
) {
	if (!v) return;
	if (Array.isArray(v)) {
		for (const s of v) if (s) out.push({ kind, value: s });
	} else {
		out.push({ kind, value: v });
	}
}

// ── Introspection ───────────────────────────────────────────────────────

/** Every kind that the given categories could emit. Used by TagFilterPanel
 *  to enumerate filterable kinds without scanning every item. */
export function kindsForCategories(categories: ItemCategory[]): string[] {
	const out = new Set<string>();
	for (const cat of categories) {
		const schema = CATEGORY_SCHEMAS[cat];
		if (!schema) continue;
		for (const rule of schema.rules) out.add(rule.kind);
	}
	return [...out];
}

export function kindMeta(kind: string): TagKindMeta {
	return KIND_META[kind] ?? {};
}

export function kindLabel(kind: string): string {
	const meta = kindMeta(kind);
	if (meta.label) return meta.label;
	if (meta.boolean?.label) return meta.boolean.label;
	return titleCaseWords(kind);
}

/** Display label for a raw tag value. Honors the kind's `formatValue`
 *  override when present; otherwise normalizes underscores to spaces
 *  and title-cases the result. */
export function valueLabel(kind: string, value: string): string {
	const override = kindMeta(kind).formatValue;
	if (override) return override(value);
	return titleCaseWords(value);
}

function titleCaseWords(s: string): string {
	return s.replace(/_/g, " ").replace(/(?<!')(\b\w)/g, (c) => c.toUpperCase());
}
