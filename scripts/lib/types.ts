/** Shared types for importer output + server/client consumers.
 *
 *  Every importer emits `ImportedItem` instances (same shape as today's
 *  `scripts/import-utils.ts` export) but the `data` field is typed by
 *  the category-specific payload defined below.
 *
 *  These types are deliberately loose where the game's data is loose —
 *  a field being `T | null` means "we have it when we have it", not
 *  "the game definitely provides null for some rows". Missing = null.
 */

import type { BuyOption } from "./buy";
import type { ItemRef } from "./crossref";

// ── Per-variation payload (used by customizable furniture, tools, photos,
// gyroids, etc. — items that keep one record with several variations) ───

export interface VariationEntry {
	/** The variant's own name (e.g. "Red", "Black", "Bear Pole" for totems). */
	variation: string | null;
	/** Pattern name (body-pattern kit), null when the variant has no pattern axis. */
	pattern: string | null;
	/** Absolute CDN URL pointing at this variant's render. Null when unknown. */
	image_url: string | null;
	/** Colors specific to this variant (distinct from the top-level
	 *  `data.colors` which unions across all variants). */
	colors: string[];
	/** Save-file identifier for this specific variant. Populated when the
	 *  spreadsheet has a matching row. */
	variant_id: number | null;
	unique_entry_id: string | null;
}

// ── Shared shape across categories ───────────────────────────────────────

export interface CommonItemData {
	/** Save-file internal ID. Matches the spreadsheet's `Internal ID`. */
	internalId: number | null;
	/** Unique Entry ID from the spreadsheet (save-file row identifier).
	 *  Absent for Nookipedia-only synthetic entries. */
	uniqueEntryId: string | null;
	/** Path-only CDN key; built from the spreadsheet's Filename. */
	filename: string | null;
	/** Nookipedia wiki URL for drill-through. */
	wiki_url: string | null;
	/** Game version the item was introduced in (Nookipedia or sheet). */
	version_added: string | null;
	/** True when the game considers the item unlocked. Mostly always true
	 *  because the spreadsheet already filters out locked content. */
	unlocked: boolean | null;
}

// ── Villager-specific payload ────────────────────────────────────────────

export interface VillagerData extends CommonItemData {
	species: number | null;        // Species enum
	gender: number | null;         // VillagerGender enum
	personality: number | null;    // Personality enum
	subtype: number | null;        // VillagerSubtype enum (A | B)
	hobby: number | null;          // Hobby enum
	sign: string | null;           // horoscope, free-form ("Leo", "Aries", ...)
	birthday: { month: number; day: number } | null;
	catchphrase: string | null;
	favorite_saying: string | null;
	favorite_song: ItemRef | null;
	styles: number[];              // Style enums
	colors: string[];              // free-form color tokens
	default_clothing: ItemRef | null;
	umbrella: ItemRef | null;
	photo: ItemRef | null;
	poster: ItemRef | null;
	name_color: string | null;
	bubble_color: string | null;
	house: {
		interior_url: string | null;
		exterior_url: string | null;
		wallpaper: ItemRef | null;
		flooring: ItemRef | null;
		music: ItemRef | null;
		music_note: string | null;
	};
	images: { full: string | null };
	paradise: {
		request: string | null;
		thought_bubble: string | null;
		song: ItemRef | null;
		furniture: ItemRef[];
	} | null;
}

// ── Furniture-like (housewares, misc, wall, ceiling, interior structures,
// gyroid, tool, fence, photo, poster) — one record, maybe many variants. ─

export interface FurnitureLikeData extends CommonItemData {
	subcategory: string | null;    // "housewares", "wall-mounted", …
	item_series: string | null;
	item_set: string | null;
	themes: string[];
	functions: string[];
	tag: string | null;
	hha_category: number | null;   // HhaCategory enum
	hha_base: number | null;
	hha_concepts: string[];        // free-form strings (Concept 1/2)
	hha_series: string | null;
	lucky: boolean | null;
	lucky_season: string | null;
	catalog: number | null;        // Catalog enum
	sell_price: number | null;
	buy: BuyOption[];
	customizable: boolean | null;
	custom_kits: number | null;
	kit_type: number | null;       // KitType enum
	custom_body_part: string | null;
	custom_pattern_part: string | null;
	variation_total: number | null;
	pattern_total: number | null;
	grid_width: number | null;
	grid_length: number | null;
	height: number | null;
	door_decor: boolean | null;
	outdoor: boolean | null;
	interactable: boolean | null;
	interaction_kind: number | null; // InteractionKind enum
	surface: boolean | null;
	speaker_type: number | null;    // SpeakerType enum
	lighting_type: number | null;   // LightingType enum
	sound_type: number | null;      // SoundType enum (gyroids)
	stack_size: number | null;
	food_power: number | null;
	size: { width: number; length: number } | null;
	colors: string[];
	season_event: string[];
	season_event_exclusive: boolean | null;
	availability: Array<{ from: string; note: string | null }>;
	variations: VariationEntry[];   // populated for customizable items
	notes: string | null;
	cyrus_price: number | null;     // the "Cyrus Customize Price" column
}

// ── Clothing-like (one item PER variation — tops/bottoms/etc.) ───────────

export interface ClothingData extends CommonItemData {
	subcategory: string | null;     // "tops", "bottoms", …
	variation_name: string | null;  // e.g. "Black" — null for variation-less items
	variation_image_url: string | null; // absolute per-variant URL from Nookipedia
	label_themes: string[];
	styles: number[];               // Style enums
	gender: number | null;          // ClothingGender enum
	villager_gender: number | null; // ClothingGender enum (villager-specific)
	seasonality: number | null;     // Season enum
	mannequin_season: number | null;// Season enum
	vill_equip: boolean | null;
	type: string | null;            // accessory type etc. (28 values, tag-worthy)
	primary_shape: string | null;
	secondary_shape: string | null;
	sort_order: number | null;
	catalog: number | null;
	sell_price: number | null;
	buy: BuyOption[];
	hha_base: number | null;
	colors: string[];
	size: { width: number; length: number } | null;
	season_event: string[];
	season_event_exclusive: boolean | null;
	availability: Array<{ from: string; note: string | null }>;
	notes: string | null;
	clothgroup_id: number | null;
}

// ── Interior (wallpaper / flooring / rug) ───────────────────────────────

export interface InteriorData extends CommonItemData {
	item_series: string | null;
	item_set: string | null;
	themes: string[];
	hha_category: number | null;
	hha_base: number | null;
	hha_concepts: string[];
	hha_series: string | null;
	tag: string | null;
	catalog: number | null;
	sell_price: number | null;
	buy: BuyOption[];
	colors: string[];
	size: { width: number; length: number } | null;
	grid_width: number | null;
	grid_length: number | null;
	availability: Array<{ from: string; note: string | null }>;
	season_event: string[];
	season_event_exclusive: boolean | null;
	notes: string | null;
	// Wallpaper-specific
	vfx: boolean | null;
	vfx_type: number | null;   // VfxType enum
	window_type: number | null;// WindowType enum
	pane_type: number | null;  // PaneType enum
	curtain_type: number | null; // CurtainType enum
	curtain_color: string | null;
	window_color: string | null;
	ceiling_type: number | null; // CeilingType enum
	// Rug-specific
	size_category: number | null; // RugSize enum
}

// ── Critter (bug / fish / sea_creature) ─────────────────────────────────

export interface CritterData extends CommonItemData {
	number: number | null;
	location: string | null;
	weather: number | null;   // Weather enum (bugs only)
	shadow: number | null;    // Shadow enum (fish)
	shadow_movement: number | null; // MovementSpeed enum (sea creatures)
	catch_difficulty: number | null; // CatchDifficulty enum (fish)
	vision: number | null;    // Vision enum (fish)
	rarity: number | null;    // Rarity enum
	total_catch: number | null;
	spawn_rates: string | null;
	sell_nook: number | null;
	sell_flick: number | null; // bugs
	sell_cj: number | null;    // fish
	sell_price: number | null; // alias = sell_nook for UI convenience
	tank_width: number | null;
	tank_length: number | null;
	catchphrases: string[];
	north_months: number[];
	north_times: Record<number, { startHour: number; endHour: number } | null>;
	south_months: number[];
	south_times: Record<number, { startHour: number; endHour: number } | null>;
	description: string | null;
	catch_phrase: string | null;
	hha_base: number | null;
	hha_category: number | null;
	colors: string[];
	lighting_type: number | null;
	icon_filename: string | null;
	critterpedia_filename: string | null;
	furniture_filename: string | null;
	images: { icon: string | null; render: string | null };
}

// ── Art ──────────────────────────────────────────────────────────────────

export interface ArtData extends CommonItemData {
	art_type: number | null;   // ArtType enum
	subcategory: number | null; // ArtCategory enum
	real_title: string | null;
	artist: string | null;
	year: string | null;
	art_style: string | null;
	size: { width: number; length: number } | null;
	has_fake: boolean | null;
	buy: BuyOption[];
	sell_price: number | null;
	availability: Array<{ from: string; note: string | null }>;
	tag: string | null;
	colors: string[];
	hha_base: number | null;
	hha_concepts: string[];
	hha_series: string | null;
	themes: string[];
	catalog: number | null;
	real_info: { description: string | null; image_url: string | null; texture_url: string | null } | null;
	fake_info: { description: string | null; image_url: string | null; texture_url: string | null } | null;
	interactable: boolean | null;
	speaker_type: number | null;
	lighting_type: number | null;
}

// ── Fossil ──────────────────────────────────────────────────────────────

export interface FossilData extends CommonItemData {
	fossil_group: string | null;
	museum_room: number | null;   // MuseumRoom enum
	description: string | null;
	sell_price: number | null;
	buy: BuyOption[];
	hha_base: number | null;
	size: { width: number; length: number } | null;
	colors: string[];
	interactable: boolean | null;
	catalog: number | null;
	images: { icon: string | null };
}

// ── Song ────────────────────────────────────────────────────────────────

export interface SongData extends CommonItemData {
	sell_price: number | null;
	buy: BuyOption[];
	source: string | null;
	source_notes: string | null;
	colors: string[];
	hha_base: number | null;
	catalog: number | null;
	mood: number | null;       // Mood enum
	composer: string | null;
	label: string | null;
	debut: string | null;
	images: { cover: string | null };
	audio: { aircheck: string | null; live: string | null };
}

// ── Reaction ────────────────────────────────────────────────────────────

export interface ReactionData extends CommonItemData {
	number: number | null;
	source: string[];
	source_notes: string | null;
	season_event: string[];
}

// ── Achievement (Nook Miles) ────────────────────────────────────────────

export interface AchievementData extends CommonItemData {
	internalName: string | null;
	internalCategory: string | null;
	number: number | null;
	description: string | null;
	criteria: string | null;
	num_tiers: number;
	tiers: Array<{
		requirement: number | null;
		reward: number | null;
		modifier: string | null;
		noun: string | null;
	}>;
	sequential: boolean;
}

// ── Recipe ──────────────────────────────────────────────────────────────

export interface RecipeData extends CommonItemData {
	diy_icon_filename: string | null;
	crafted_item_internal_id: number | null;
	/** Resolved crafted item — ItemRef with id/image. Null when the
	 *  crafted item couldn't be resolved (unreleased/DLC) or the recipe
	 *  has no crafted item (cooking recipes point at food items which
	 *  usually resolve, but some don't match). */
	crafted_item: { id: string | null; name: string; image: string | null } | null;
	recipe_category: number | null; // RecipeCategory enum
	card_color: string | null;
	serial_id: string | null;
	season_event: string[];
	season_event_exclusive: boolean | null;
	/** Each material resolved to a catalog item at build time so the UI
	 *  can render icons + drill-through. `id`/`image` null when the
	 *  material name couldn't be mapped to a catalog entry. */
	materials: Array<{ id: string | null; name: string; image: string | null; count: number }>;
	sell_price: number | null;
	buy: BuyOption[];
	recipes_to_unlock: number | null;
	availability: Array<{ from: string; note: string | null }>;
}

// ── Material / Plant (from Other sheet + items.json) ────────────────────

export interface MaterialData extends CommonItemData {
	stack_size: number | null;
	food_power: number | null;
	source: string[];          // always array, parsed from `Source` + availability
	source_notes: string | null;
	season_event: string[];
	season_event_exclusive: boolean | null;
	hha_base: number | null;
	catalog: number | null;
	sell_price: number | null;
	buy: BuyOption[];
	colors: string[];
	tag: string | null;
	material_type: string | null;      // Nookipedia ("tree", "fish", "shell", …)
	material_seasonality: number | null; // Season enum
	edible: boolean | null;
	inventory_filename: string | null;
	storage_filename: string | null;
	availability: Array<{ from: string; note: string | null }>;
}

export interface PlantData extends MaterialData {
	plant_type: "tree" | "sapling" | "flower" | "bush" | "crop" | "mushroom" | "vine" | "other" | null;
	/** Flower species (Rose / Tulip / etc.) — derived from the name when
	 *  plant_type === "flower". Null for non-flowers. */
	species: string | null;
	/** Hybrid flag for flowers (null for other plant types). */
	is_hybrid: boolean | null;
	/** For fruit-producing plants, the ItemRef of the fruit they produce. */
	fruit_from: ItemRef | null;
}

// ── Special NPC ─────────────────────────────────────────────────────────

export interface SpecialNpcData extends CommonItemData {
	gender: number | null;     // VillagerGender
	gender_asia: number | null;// VillagerGender
	hobby: number | null;      // Hobby
	birthday: { month: number; day: number } | null;
	umbrella: ItemRef | null;
	umbrella_hhp: ItemRef | null;
	name_color: string | null;
	bubble_color: string | null;
	npc_id: string | null;
	icon_filename: string | null;
	photo_filename: string | null;
	/** Free-form Nookipedia-provided flavor (where they show up, services, etc.). */
	description: string | null;
	appearances: string[];     // prior games
	wiki_url: string | null;
}

// ── Master ImportedItem (what each importer produces) ───────────────────

export interface ImportedItem {
	id: string;
	category: string;
	name: string;
	image: string | null;
	data: Record<string, unknown>;
}
