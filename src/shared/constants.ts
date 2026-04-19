import type { CollectionStatus, ItemCategory, Season } from "./types";

/** Human-readable labels for each category */
export const CATEGORY_LABELS: Record<ItemCategory, string> = {
	villager: "Villagers",
	special_npc: "Special NPCs",
	bug: "Bugs",
	fish: "Fish",
	sea_creature: "Sea Creatures",
	fossil: "Fossils",
	art: "Art",
	song: "K.K. Songs",
	recipe: "DIY Recipes",
	gyroid: "Gyroids",
	reaction: "Reactions",
	achievement: "Nook Miles",
	furniture: "Furniture",
	interior_structure: "Interior Structures",
	clothing: "Clothing",
	wallpaper: "Wallpaper",
	flooring: "Flooring",
	rug: "Rugs",
	tool: "Tools",
	fence: "Fencing",
	photo: "Photos",
	poster: "Posters",
	plant: "Plants",
	material: "Materials",
};

/**
 * Valid statuses for each category, ordered from lowest to highest progression.
 * The last status in the array is the "complete" state.
 */
export const CATEGORY_STATUSES: Record<ItemCategory, CollectionStatus[]> = {
	bug: ["caught", "donated"],
	fish: ["caught", "donated"],
	sea_creature: ["caught", "donated"],
	fossil: ["found", "donated"],
	art: ["owned", "donated"],
	villager: ["past", "current"],
	special_npc: ["met"],
	recipe: ["learned"],
	song: ["owned"],
	gyroid: ["owned"],
	reaction: ["learned"],
	achievement: ["in_progress", "completed"],
	furniture: ["cataloged", "owned"],
	interior_structure: ["cataloged", "owned"],
	clothing: ["cataloged", "owned"],
	wallpaper: ["cataloged", "owned"],
	flooring: ["cataloged", "owned"],
	rug: ["cataloged", "owned"],
	tool: ["owned"],
	fence: ["learned"],
	photo: ["owned"],
	poster: ["owned"],
	plant: ["planted", "grown"],
	material: ["owned"],
};

/** Categories grouped by section for navigation/display */
export const CATEGORY_GROUPS = [
	{
		label: "Museum",
		categories: ["bug", "fish", "sea_creature", "fossil", "art"] as ItemCategory[],
	},
	{
		label: "Collectibles",
		categories: ["song", "recipe", "gyroid", "reaction", "plant"] as ItemCategory[],
	},
	{
		label: "Catalog",
		categories: [
			"furniture",
			"clothing",
			"wallpaper",
			"flooring",
			"rug",
			"tool",
			"photo",
			"poster",
		] as ItemCategory[],
	},
	{
		label: "Island Life",
		categories: ["villager", "special_npc", "achievement"] as ItemCategory[],
	},
	{
		label: "Miscellaneous",
		categories: ["fence", "material", "interior_structure"] as ItemCategory[],
	},
];

/** Categories excluded from completion tracking by default.
 *  New villages inherit this list; users can override per-village. */
export const DEFAULT_EXCLUDED_CATEGORIES: ItemCategory[] = [
	"fence",
	"material",
	"special_npc",
	"interior_structure",
];

/** Resolve a village's effective excluded set — falls back to the
 *  default when the village hasn't been explicitly configured. */
export function getExcludedCategories(
	village: { excludedCategories?: ItemCategory[] | null } | null,
): Set<ItemCategory> {
	const list = village?.excludedCategories ?? DEFAULT_EXCLUDED_CATEGORIES;
	return new Set(list);
}

/** Get the current real-world season (used for theme rotation) */
export function getSeason(): Season {
	const month = new Date().getMonth(); // 0-11
	if (month >= 2 && month <= 4) return "spring";
	if (month >= 5 && month <= 7) return "summer";
	if (month >= 8 && month <= 10) return "autumn";
	return "winter";
}

/** Status labels for display */
export const STATUS_LABELS: Record<CollectionStatus, string> = {
	caught: "Caught",
	donated: "Donated",
	found: "Found",
	owned: "Owned",
	cataloged: "Cataloged",
	learned: "Learned",
	grown: "Grown",
	planted: "Planted",
	met: "Met",
	current: "Current Resident",
	past: "Past Resident",
	in_progress: "In Progress",
	completed: "Completed",
};
