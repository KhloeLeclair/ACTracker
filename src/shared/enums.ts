/** Shared enum tables for AC:NH reference data.
 *
 *  Mirror of scripts/lib/enums.ts minus the alias tables and parseEnum
 *  drift-tracking logic. The import pipeline (scripts/) re-exports these
 *  verbatim and adds alias/warning handling on top; the client imports
 *  them for rendering (enumLabel) and for equality comparisons against
 *  stored enum codes.
 *
 *  Stability rule: once an integer is assigned to a name it never moves.
 *  Extend by appending. See scripts/lib/enums.ts for the matching alias
 *  tables that the importer uses.
 */

// ── Catalog state ────────────────────────────────────────────────────────

export const Catalog = {
	not_in_catalog: 0,
	not_for_sale: 1,
	for_sale: 2,
	seasonal: 3,
} as const;
export type CatalogValue = (typeof Catalog)[keyof typeof Catalog];

// ── Yes/No bools ─────────────────────────────────────────────────────────

export const YesNo = { no: 0, yes: 1 } as const;

// ── Villager / NPC attributes ────────────────────────────────────────────

export const Personality = {
	normal: 0,
	peppy: 1,
	snooty: 2,
	big_sister: 3,
	lazy: 4,
	jock: 5,
	cranky: 6,
	smug: 7,
} as const;

export const VillagerSubtype = { a: 0, b: 1 } as const;

export const VillagerGender = { male: 0, female: 1 } as const;

export const Hobby = {
	nature: 0,
	education: 1,
	fashion: 2,
	fitness: 3,
	music: 4,
	play: 5,
} as const;

// ── Clothing attributes ──────────────────────────────────────────────────

export const ClothingGender = {
	free: 0,
	manly: 1,
	womanly: 2,
} as const;

export const Style = {
	simple: 0,
	active: 1,
	cool: 2,
	cute: 3,
	elegant: 4,
	gorgeous: 5,
	none: 6,
} as const;

export const Season = {
	all_year: 0,
	spring: 1,
	summer: 2,
	fall: 3,
	winter: 4,
} as const;

// ── Furniture / interior attributes ──────────────────────────────────────

export const KitType = {
	none: 0,
	normal: 1,
	pumpkin: 2,
	rainbow_feather: 3,
} as const;

export const HhaCategory = {
	none: 0,
	ac: 1,
	appliance: 2,
	audio: 3,
	clock: 4,
	doll: 5,
	dresser: 6,
	food: 7,
	kitchen: 8,
	lighting: 9,
	musical_instrument: 10,
	pet: 11,
	plant: 12,
	small_goods: 13,
	tv: 14,
	trash: 15,
} as const;

export const LightingType = {
	no_lighting: 0,
	candle: 1,
	emission: 2,
	fluorescent: 3,
	monitor: 4,
	shade: 5,
	spotlight: 6,
} as const;

export const SpeakerType = {
	does_not_play_music: 0,
	cheap: 1,
	hi_fi: 2,
	music_box: 3,
	phono: 4,
	retro: 5,
} as const;

export const SoundType = {
	crash: 0,
	drum_set: 1,
	hi_hat: 2,
	kick: 3,
	melody: 4,
	snare: 5,
} as const;

export const InteractionKind = {
	bed: 0,
	chair: 1,
	kitchenware: 2,
	mirror: 3,
	music_player: 4,
	musical_instrument: 5,
	storage: 6,
	tv: 7,
	toilet: 8,
	trash: 9,
	wardrobe: 10,
	workbench: 11,
} as const;

// ── Critter-specific ─────────────────────────────────────────────────────

export const Weather = {
	any_weather: 0,
	any_except_rain: 1,
	rain_only: 2,
} as const;

export const Shadow = {
	tiny: 0,
	small: 1,
	medium: 2,
	large: 3,
	very_large: 4,
	very_large_finned: 5,
	huge: 6,
	long: 7,
} as const;

export const CatchDifficulty = {
	very_easy: 0,
	easy: 1,
	medium: 2,
	hard: 3,
	very_hard: 4,
} as const;

export const Vision = {
	very_narrow: 0,
	narrow: 1,
	medium: 2,
	wide: 3,
	very_wide: 4,
} as const;

export const MovementSpeed = {
	stationary: 0,
	very_slow: 1,
	slow: 2,
	medium: 3,
	fast: 4,
	very_fast: 5,
} as const;

export const MuseumRoom = {
	room_1: 0,
	room_2: 1,
	room_3: 2,
} as const;

// ── Art ──────────────────────────────────────────────────────────────────

export const ArtType = {
	painting: 0,
	sculpture: 1,
} as const;

export const ArtCategory = {
	wall_mounted: 0,
	housewares: 1,
	miscellaneous: 2,
	ceiling_decor: 3,
} as const;

// ── Item-generic ─────────────────────────────────────────────────────────

export const Currency = {
	bells: 0,
	poki: 1,
	nook_miles: 2,
	nook_points: 3,
	heart_crystals: 4,
	hotel_tickets: 5,
} as const;

export const RecipeCategory = {
	other: 0,
	savory: 1,
	sweet: 2,
	equipment: 3,
	tools: 4,
	housewares: 5,
	miscellaneous: 6,
	wall_mounted: 7,
	ceiling_decor: 8,
	floors: 9,
	rugs: 10,
	wallpaper: 11,
} as const;

export const ConstructionCategory = {
	bridge: 0,
	door: 1,
	equipment: 2,
	incline: 3,
	mailbox: 4,
	roof: 5,
	siding: 6,
} as const;

export const RugSize = { small: 0, medium: 1, large: 2 } as const;

export const VfxType = {
	light_off: 0,
	random: 1,
	synchro: 2,
} as const;

export const WindowType = {
	none: 0,
	single_pane: 1,
	four_pane: 2,
	sliding_pane: 3,
	arch: 4,
	circle: 5,
} as const;

export const PaneType = { glass: 0, screen: 1 } as const;

export const CurtainType = {
	none: 0,
	curtains: 1,
	roller_shades: 2,
	slatted_blinds: 3,
} as const;

export const CeilingType = {
	plain: 0,
	cloth: 1,
	gold: 2,
	stone: 3,
	tile: 4,
	wood: 5,
} as const;

export const Mood = {
	i_feel_good: 0,
	a_little_blue: 1,
	a_little_grumpy: 2,
	its_hard_to_say: 3,
	laid_back: 4,
} as const;

export const Rarity = {
	very_common: 0,
	common: 1,
	uncommon: 2,
	rare: 3,
	very_rare: 4,
	ultra_rare: 5,
} as const;

// ── Tables + helpers ─────────────────────────────────────────────────────

const TABLES: Record<string, Record<string, number>> = {
	Catalog,
	YesNo,
	Personality,
	VillagerSubtype,
	VillagerGender,
	Hobby,
	ClothingGender,
	Style,
	Season,
	KitType,
	HhaCategory,
	LightingType,
	SpeakerType,
	SoundType,
	InteractionKind,
	Weather,
	Shadow,
	CatchDifficulty,
	Vision,
	MovementSpeed,
	MuseumRoom,
	ArtType,
	ArtCategory,
	Currency,
	RecipeCategory,
	ConstructionCategory,
	RugSize,
	VfxType,
	WindowType,
	PaneType,
	CurtainType,
	CeilingType,
	Mood,
	Rarity,
};

const REVERSE: Record<string, Map<number, string>> = {};

function reverseFor(kind: string): Map<number, string> {
	const cached = REVERSE[kind];
	if (cached) return cached;
	const table = TABLES[kind];
	if (!table) throw new Error(`[enums] unknown enum kind "${kind}"`);
	const m = new Map<number, string>();
	for (const [k, v] of Object.entries(table)) m.set(v, k);
	REVERSE[kind] = m;
	return m;
}

/** Reverse lookup: integer code → canonical snake key. Returns null for
 *  unknown codes so older data carrying retired values doesn't crash UI. */
export function enumKey(kind: string, value: number | null | undefined): string | null {
	if (value === null || value === undefined) return null;
	return reverseFor(kind).get(value) ?? null;
}

/** UI-friendly Title Case label for an enum code. Handles short words
 *  (AC, TV) as initialisms and drops underscores. */
export function enumLabel(kind: string, value: number | null | undefined): string | null {
	const key = enumKey(kind, value);
	if (!key) return null;
	return key
		.split("_")
		.map((w) => (w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
		.join(" ");
}

/** Every known enum kind — useful for debugging and docs pages. */
export const ENUM_KINDS = Object.keys(TABLES);
