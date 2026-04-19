/**
 * Image URL construction for game items.
 *
 * Items in the DB store the filename portion of their CDN URL (e.g. "Ins10")
 * rather than a full URL. The subdirectory is derived from the item's
 * category via the `CATEGORY_SUBDIR` map below. This keeps the stored data
 * compact and lets us swap CDN hosts without touching the DB.
 *
 * For items that need a non-default subdir (e.g. cooking recipes, which live
 * under `CookingIcon` while DIY recipes use the category default
 * `DIYRecipeIcon`), the import pipeline can store a path-qualified key like
 * `"CookingIcon/CookPasta"`. The helper detects the `/` and uses the stored
 * value as-is, bypassing the category lookup.
 *
 * Variants (furniture form of a critter, closet icon of clothing, fake art,
 * album art for songs, etc.) live under `data.images` as a path-qualified
 * map — the variant stores its own subdir, so it's always explicit.
 *
 * Both the client and the server (OG meta tag rendering, save imports) use
 * this helper so the CDN base is centralized.
 */

const CDN_BASE = "https://cdn.actracker.khloeleclair.dev/";
const CDN_ART_BASE = "https://acnhcdn.com/art/";
const IMAGE_EXT = ".png";

/** Default CDN subdirectory for each item category. Derived from the import
 *  scripts in scripts/import-*.ts — if the game ever adds a new icon bucket
 *  or we change how we resolve an existing one, update here rather than
 *  re-seeding. */
const CATEGORY_SUBDIR: Record<string, string> = {
	// Critters — catalog / critterpedia menu icon
	bug: "MenuIcon",
	fish: "MenuIcon",
	sea_creature: "MenuIcon",

	// NPCs
	villager: "NpcIcon",
	special_npc: "NpcIcon",

	// Mechanical categories
	reaction: "ManpuIcon",
	recipe: "DIYRecipeIcon",

	// Everything else — furniture / placed-item icon
	art: "FtrIcon",
	fossil: "FtrIcon",
	song: "FtrIcon",
	gyroid: "FtrIcon",
	furniture: "FtrIcon",
	clothing: "FtrIcon",
	wallpaper: "FtrIcon",
	flooring: "FtrIcon",
	rug: "FtrIcon",
	tool: "FtrIcon",
	fence: "FtrIcon",
	photo: "FtrIcon",
	poster: "FtrIcon",
	plant: "FtrIcon",
	material: "FtrIcon",
	achievement: "FtrIcon",
};

/** Minimum shape needed to build an image URL. Accepts either a full GameItem
 *  or a lighter object with just the fields we care about — useful for
 *  tests, import pipelines, and server-side OG rendering. */
export interface ItemImageSource {
	category?: string;
	image?: string | null;
	data?: Record<string, unknown> | null;
}

/** Build a full CDN URL for an item's image. Returns null if the item has
 *  no stored image (or the requested variant doesn't exist).
 *
 *  Lookup order:
 *    1. If `variant` is provided, look it up in `data.images[variant]`.
 *       Variant values are expected to be path-qualified (e.g.
 *       "FtrIcon/FtrAtlasmoth_Remake_0_0"), so we use them as-is.
 *    2. Otherwise use `item.image`. If it contains a `/`, it's treated as
 *       a pre-qualified path. If not, the category's default subdir from
 *       `CATEGORY_SUBDIR` is prepended.
 *
 *  Callers that want to fall back to the primary when a variant is missing
 *  should chain explicitly:
 *    itemImageUrl(item, 'furniture') ?? itemImageUrl(item)
 */
export function itemImageUrl(
	item: ItemImageSource | null | undefined,
	variant?: string,
): string | null {
	const key = itemImageKey(item, variant);
	return key ? buildUrl(key) : null;
}

/** Like itemImageUrl but returns the path-qualified key (no CDN base, no
 *  extension) — e.g. "NpcIcon/rcm". Shared with the mirror tooling so the
 *  set of keys we upload to R2 is exactly what the app asks for. */
export function itemImageKey(
	item: ItemImageSource | null | undefined,
	variant?: string,
): string | null {
	if (!item) return null;

	if (variant) {
		const images = (item.data as { images?: Record<string, string> } | null | undefined)
			?.images;
		const value = images?.[variant];
		return value ? qualify(value, item.category) : null;
	}

	if (!item.image) return null;
	return qualify(item.image, item.category);
}

/** Low-level: wrap a pre-qualified path key like "MenuIcon/Ins10" in the
 *  CDN base + extension. Exposed so other server paths (meta rendering,
 *  custom URL generation) can build URLs from keys obtained elsewhere. */
export function buildItemImageUrl(key: string): string {
	return buildUrl(key);
}

/** Build an URL for the full-resolution artwork render of a painting from
 *  the CDN's `/art/` directory. These images are distinct from the
 *  FtrIcon-based object icons and are only available for wall-mounted
 *  paintings — sculptures return `null` since they don't have counterparts
 *  in the /art/ path.
 *
 *  The fake variant is the same filename with a "Fake" suffix. Returns
 *  `null` if the requested variant doesn't exist (item is a sculpture,
 *  has no image, or the 'fake' variant was requested on an item with
 *  `data.has_fake === false`). */
export function artImageUrl(
	item: ItemImageSource | null | undefined,
	variant: "real" | "fake" = "real",
): string | null {
	if (!item?.image) return null;
	if (item.category !== "art") return null;
	const data = item.data as { art_type?: number; has_fake?: boolean } | null | undefined;
	// ArtType enum: 0 = painting, 1 = sculpture. Only paintings have art URLs.
	if (data?.art_type !== 0) return null;
	if (variant === "fake" && !data?.has_fake) return null;
	const filename = variant === "fake" ? `${item.image}Fake` : item.image;
	return CDN_ART_BASE + filename + IMAGE_EXT;
}

/** If `key` already contains a subdir ("MenuIcon/Ins10"), return it verbatim.
 *  Otherwise prepend the category's default subdir from the map, defaulting
 *  to FtrIcon for any unknown category. */
function qualify(key: string, category?: string): string {
	if (key.includes("/")) return key;
	const subdir = (category && CATEGORY_SUBDIR[category]) || "FtrIcon";
	return `${subdir}/${key}`;
}

function buildUrl(qualifiedKey: string): string {
	return CDN_BASE + qualifiedKey + IMAGE_EXT;
}
