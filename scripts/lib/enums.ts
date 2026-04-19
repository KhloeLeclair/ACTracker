/** Importer-side enum plumbing.
 *
 *  The canonical enum tables + `enumKey` / `enumLabel` helpers live in
 *  `src/shared/enums.ts` so the client can render stored codes. This
 *  module re-exports them and adds the alias tables + `parseEnum()` drift
 *  tracker the importer needs when converting raw sheet/API strings to
 *  canonical integer codes.
 */

import {
	ArtCategory,
	ArtType,
	Catalog,
	CatchDifficulty,
	CeilingType,
	ClothingGender,
	ConstructionCategory,
	Currency,
	CurtainType,
	ENUM_KINDS,
	HhaCategory,
	Hobby,
	InteractionKind,
	KitType,
	LightingType,
	Mood,
	MovementSpeed,
	MuseumRoom,
	PaneType,
	Personality,
	Rarity,
	RecipeCategory,
	RugSize,
	Season,
	Shadow,
	SoundType,
	SpeakerType,
	Style,
	VfxType,
	VillagerGender,
	VillagerSubtype,
	Vision,
	Weather,
	WindowType,
	YesNo,
	enumKey,
	enumLabel,
} from "@shared/enums";

export {
	ArtCategory,
	ArtType,
	Catalog,
	CatchDifficulty,
	CeilingType,
	ClothingGender,
	ConstructionCategory,
	Currency,
	CurtainType,
	ENUM_KINDS,
	HhaCategory,
	Hobby,
	InteractionKind,
	KitType,
	LightingType,
	Mood,
	MovementSpeed,
	MuseumRoom,
	PaneType,
	Personality,
	Rarity,
	RecipeCategory,
	RugSize,
	Season,
	Shadow,
	SoundType,
	SpeakerType,
	Style,
	VfxType,
	VillagerGender,
	VillagerSubtype,
	Vision,
	Weather,
	WindowType,
	YesNo,
	enumKey,
	enumLabel,
};

// ── Alias tables — raw string ↦ canonical snake key ──────────────────────
//    Each enum may have multiple spreadsheet/API spellings (Autumn⇔Fall,
//    MusicalInstrument⇔Musical Instrument, etc.); the alias table maps
//    them to the canonical snake_case key used in the table.

type AliasMap = Record<string, string>;

const ALIASES: Record<string, AliasMap> = {
	Catalog: {
		"for sale": "for_sale",
		"not for sale": "not_for_sale",
		"not in catalog": "not_in_catalog",
		seasonal: "seasonal",
	},
	YesNo: {
		yes: "yes", no: "no", true: "yes", false: "no", "1": "yes", "0": "no",
	},
	Personality: {
		normal: "normal", peppy: "peppy", snooty: "snooty",
		"big sister": "big_sister", uchi: "big_sister",
		lazy: "lazy", jock: "jock", cranky: "cranky", smug: "smug",
	},
	VillagerSubtype: { a: "a", b: "b" },
	VillagerGender: { male: "male", female: "female", m: "male", f: "female" },
	Hobby: {
		nature: "nature", education: "education", fashion: "fashion",
		fitness: "fitness", music: "music", play: "play",
	},
	ClothingGender: {
		free: "free", any: "free", unisex: "free",
		manly: "manly", womanly: "womanly", male: "manly", female: "womanly",
	},
	Style: {
		simple: "simple", active: "active", cool: "cool", cute: "cute",
		elegant: "elegant", gorgeous: "gorgeous", none: "none",
	},
	Season: {
		"all year": "all_year", "all-year": "all_year",
		spring: "spring", summer: "summer",
		fall: "fall", autumn: "fall", winter: "winter",
	},
	KitType: {
		none: "none", normal: "normal", pumpkin: "pumpkin",
		"rainbow feather": "rainbow_feather",
	},
	HhaCategory: {
		none: "none", ac: "ac", appliance: "appliance", audio: "audio",
		clock: "clock", doll: "doll", dresser: "dresser", food: "food",
		kitchen: "kitchen", lighting: "lighting",
		musicalinstrument: "musical_instrument",
		"musical instrument": "musical_instrument",
		pet: "pet", plant: "plant",
		smallgoods: "small_goods", "small goods": "small_goods",
		tv: "tv", trash: "trash",
	},
	LightingType: {
		"no lighting": "no_lighting", candle: "candle", emission: "emission",
		fluorescent: "fluorescent", monitor: "monitor",
		shade: "shade", spotlight: "spotlight",
	},
	SpeakerType: {
		"does not play music": "does_not_play_music", cheap: "cheap",
		"hi-fi": "hi_fi", hifi: "hi_fi",
		"music box": "music_box", phono: "phono", retro: "retro",
	},
	SoundType: {
		crash: "crash", "drum set": "drum_set",
		"hi-hat": "hi_hat", hihat: "hi_hat",
		kick: "kick", melody: "melody", snare: "snare",
	},
	InteractionKind: {
		bed: "bed", chair: "chair", kitchenware: "kitchenware",
		mirror: "mirror", "music player": "music_player",
		"musical instrument": "musical_instrument",
		storage: "storage", tv: "tv", toilet: "toilet",
		trash: "trash", wardrobe: "wardrobe", workbench: "workbench",
	},
	Weather: {
		"any weather": "any_weather", any: "any_weather",
		"any except rain": "any_except_rain", "rain only": "rain_only",
	},
	Shadow: {
		tiny: "tiny", small: "small", medium: "medium", large: "large",
		"very large": "very_large",
		"very large (finned)": "very_large_finned",
		huge: "huge", long: "long",
		"x-small": "tiny", "x-large": "huge",
		"x-large w/fin": "very_large_finned", "xx-large": "huge",
	},
	CatchDifficulty: {
		"very easy": "very_easy", easy: "easy", medium: "medium",
		hard: "hard", "very hard": "very_hard",
	},
	Vision: {
		"very narrow": "very_narrow", narrow: "narrow", medium: "medium",
		wide: "wide", "very wide": "very_wide",
	},
	MovementSpeed: {
		stationary: "stationary", "very slow": "very_slow", slow: "slow",
		medium: "medium", fast: "fast", "very fast": "very_fast",
	},
	MuseumRoom: {
		"room 1": "room_1", "room 2": "room_2", "room 3": "room_3",
	},
	ArtType: {
		painting: "painting", sculpture: "sculpture", statue: "sculpture",
	},
	Currency: {
		bells: "bells", poki: "poki", "nook miles": "nook_miles",
		nookmiles: "nook_miles", "nook points": "nook_points",
		"heart crystals": "heart_crystals", "hotel tickets": "hotel_tickets",
	},
	RecipeCategory: {
		savory: "savory", sweet: "sweet", tools: "tools",
		equipment: "equipment", other: "other", diy: "other",
		housewares: "housewares", miscellaneous: "miscellaneous",
		"wall-mounted": "wall_mounted", "wall mounted": "wall_mounted",
		"ceiling decor": "ceiling_decor",
		floors: "floors", rugs: "rugs", wallpaper: "wallpaper",
	},
	ConstructionCategory: {
		bridge: "bridge", door: "door", equipment: "equipment",
		incline: "incline", mailbox: "mailbox", roof: "roof", siding: "siding",
	},
	ArtCategory: {
		"wall-mounted": "wall_mounted", "wall mounted": "wall_mounted",
		housewares: "housewares", miscellaneous: "miscellaneous",
		"ceiling decor": "ceiling_decor",
	},
	RugSize: { small: "small", medium: "medium", large: "large" },
	VfxType: {
		lightoff: "light_off", "light off": "light_off",
		random: "random", synchro: "synchro",
	},
	WindowType: {
		none: "none", "single pane": "single_pane",
		"four pane": "four_pane", "sliding pane": "sliding_pane",
		arch: "arch", circle: "circle",
	},
	PaneType: { glass: "glass", screen: "screen" },
	CurtainType: {
		none: "none", curtains: "curtains",
		"roller shades": "roller_shades", "slatted blinds": "slatted_blinds",
	},
	CeilingType: {
		plain: "plain", cloth: "cloth", gold: "gold",
		stone: "stone", tile: "tile", wood: "wood",
	},
	Mood: {
		"i feel good!": "i_feel_good", "i feel good": "i_feel_good",
		"a little blue...": "a_little_blue", "a little blue": "a_little_blue",
		"a little grumpy...": "a_little_grumpy", "a little grumpy": "a_little_grumpy",
		"it's hard to say": "its_hard_to_say", "its hard to say": "its_hard_to_say",
		"laid-back": "laid_back", "laid back": "laid_back",
	},
	Rarity: {
		"very common": "very_common", common: "common", uncommon: "uncommon",
		rare: "rare", "very rare": "very_rare",
		"ultra-rare": "ultra_rare", "ultra rare": "ultra_rare",
	},
};

// Rebuild the TABLES map here — we don't export it from shared. Just assemble
// it from the individual exports so parseEnum can look up by kind name.
const TABLES: Record<string, Record<string, number>> = {
	ArtCategory, ArtType, Catalog, CatchDifficulty, CeilingType, ClothingGender,
	ConstructionCategory, Currency, CurtainType, HhaCategory, Hobby,
	InteractionKind, KitType, LightingType, Mood, MovementSpeed, MuseumRoom,
	PaneType, Personality, Rarity, RecipeCategory, RugSize, Season, Shadow,
	SoundType, SpeakerType, Style, VfxType, VillagerGender, VillagerSubtype,
	Vision, Weather, WindowType, YesNo,
};

// ── Warnings channel ─────────────────────────────────────────────────────

interface EnumWarning {
	kind: string;
	raw: string;
	context?: string;
}

const WARNINGS: EnumWarning[] = [];

/** Drain and return accumulated parseEnum warnings. */
export function takeEnumWarnings(): EnumWarning[] {
	const out = WARNINGS.slice();
	WARNINGS.length = 0;
	return out;
}

/** Parse a raw spreadsheet/API value into its enum integer code. Returns
 *  null for empty / "NA" / unknown inputs. Unknown non-empty inputs emit
 *  a warning.
 *
 *  `context` is a human-readable string (e.g. "Housewares › ? Block") used
 *  in drift reports. */
export function parseEnum(kind: string, raw: unknown, context?: string): number | null {
	if (raw === null || raw === undefined) return null;
	const s = String(raw).trim();
	if (s === "" || s === "NA") return null;
	if (s.toLowerCase() === "none") {
		// "None" is a real value for some enums (Style, HhaCategory, KitType,
		// InteractionKind). Let it fall through; the table lookup handles it.
	}
	const alias = ALIASES[kind];
	const normalized = alias?.[s.toLowerCase()];
	const table = TABLES[kind];
	if (!table) throw new Error(`[enums] unknown enum kind "${kind}"`);
	const key = normalized ?? s.toLowerCase();
	if (key in table) return table[key];
	const snakey = s.toLowerCase().replace(/[^a-z0-9]+/g, "_");
	if (snakey in table) return table[snakey];
	WARNINGS.push({ kind, raw: s, context });
	return null;
}
