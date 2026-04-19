/** Cross-reference resolution and drift tracking.
 *
 *  ItemRef = a named reference to another item (a villager's favorite song,
 *  a house's wallpaper, etc.). Imported by name, resolved to a catalog
 *  item ID at build time. Unresolved refs surface as warnings via the
 *  Resolver.report() call — if a villager's favorite song name can't be
 *  mapped to a song item, the build team should know.
 */

import { readFileSync, existsSync } from "node:fs";

/** A reference to another catalog item. `id` is null when name lookup
 *  fails; UI renders unresolved refs as plain text. */
export interface ItemRef {
	id: string | null;
	name: string;
	/** Path-only image key suitable for itemImageUrl(). Null when the ref
	 *  is unresolved or the target lacks an image. */
	image: string | null;
	/** Optional variation string — used for clothing ("Red" vs "Blue") and
	 *  anywhere a specific variant is pinned. */
	variation?: string | null;
}

/** An entry fed into the resolver — the catalog item's own name + id +
 *  image + optional variation. */
export interface RefTarget {
	id: string;
	image: string | null;
	variation?: string | null;
}

/** One unresolved reference, captured for the end-of-build report. */
export interface UnresolvedRef {
	/** Category of the item that owns this reference (villager, special_npc, …). */
	sourceCategory: string;
	/** ID of the owning item. */
	sourceId: string;
	/** Display name of the owning item — so reports are readable. */
	sourceName: string;
	/** Which field held the bad ref ("favorite_song", "house.wallpaper", …). */
	field: string;
	/** Category we were searching in (song, wallpaper, …). */
	targetCategory: string;
	/** Value that couldn't be resolved. */
	targetName: string;
	/** Optional variation that also failed to match. */
	targetVariation?: string;
}

/** Normalize a name for map lookup — lowercase, strip non-alphanumerics.
 *  Shared between Resolver index building and lookup so both sides agree. */
function norm(s: string): string {
	return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Look up an entry in the allowlist (crossref-allow.json). Expected shape:
 *    {
 *      "villager.favorite_song": ["Acoustic", "DJ K.K."],
 *      "villager.house.wallpaper": ["Some Wallpaper"],
 *      ...
 *    }
 *  Keys are "<sourceCategory>.<field>"; values are target names that are
 *  known-missing and shouldn't fail the build. */
type Allowlist = Record<string, string[]>;

export class Resolver {
	/** Per-target-category lookup table, keyed on normalized name. */
	private index = new Map<string, Map<string, RefTarget>>();
	/** Per-target-category lookup table with variation, keyed on
	 *  normalized name + "|" + normalized variation. Used by clothing. */
	private variantIndex = new Map<string, Map<string, RefTarget>>();
	/** Special map: internal-ID → catalog item ID (for Paradise Planning). */
	private internalIdIndex = new Map<string, Map<number, RefTarget>>();
	private unresolved: UnresolvedRef[] = [];
	private allow: Allowlist = {};

	/** Load a JSON allowlist of known-missing targets. Silently no-ops if
	 *  the file doesn't exist. */
	loadAllowlist(path: string): void {
		if (!existsSync(path)) return;
		try {
			this.allow = JSON.parse(readFileSync(path, "utf8")) as Allowlist;
		} catch (err) {
			console.error(`[crossref] failed to parse allowlist at ${path}:`, err);
		}
	}

	/** Register every item in a category so refs pointing at them can be
	 *  resolved. `entries` is usually derived from the importer's output
	 *  array before those items get serialized to SQL. */
	registerCategory(
		category: string,
		entries: Array<{ id: string; name: string; image: string | null; variation?: string | null; internalId?: number | null }>,
	): void {
		const byName = this.index.get(category) ?? new Map<string, RefTarget>();
		const byVariant = this.variantIndex.get(category) ?? new Map<string, RefTarget>();
		const byInternal = this.internalIdIndex.get(category) ?? new Map<number, RefTarget>();
		for (const e of entries) {
			const target: RefTarget = { id: e.id, image: e.image, variation: e.variation ?? null };
			// Plain name lookup — first occurrence wins (clothing has many
			// variants under the same name; pointing at any of them gets
			// the UI close enough to link correctly).
			const key = norm(e.name);
			if (!byName.has(key)) byName.set(key, target);
			// Name+variation lookup — clothing's real resolution path.
			if (e.variation) {
				byVariant.set(`${key}|${norm(e.variation)}`, target);
			}
			// Internal-ID lookup for Paradise Planning furniture lists.
			if (e.internalId !== undefined && e.internalId !== null) {
				byInternal.set(e.internalId, target);
			}
		}
		this.index.set(category, byName);
		this.variantIndex.set(category, byVariant);
		this.internalIdIndex.set(category, byInternal);
	}

	/** Resolve a name (plus optional variation) to an ItemRef. If resolution
	 *  fails, returns an ItemRef with `id: null` AND records the miss in
	 *  the unresolved list. Allowlisted misses are silent.
	 *
	 *  Pass `silent: true` to suppress miss recording — useful when a caller
	 *  is speculatively probing multiple categories and will log once after
	 *  all attempts. */
	resolveByName(args: {
		sourceCategory: string;
		sourceId: string;
		sourceName: string;
		field: string;
		targetCategory: string;
		targetName: string;
		targetVariation?: string | null;
		silent?: boolean;
	}): ItemRef {
		const { targetCategory, targetName } = args;
		const variation = args.targetVariation ?? null;
		const key = norm(targetName);

		// Try exact variation match first, then any variant of the same name.
		const variantMap = this.variantIndex.get(targetCategory);
		const nameMap = this.index.get(targetCategory);
		let target: RefTarget | undefined;
		if (variation && variantMap) {
			target = variantMap.get(`${key}|${norm(variation)}`);
		}
		if (!target && nameMap) {
			target = nameMap.get(key);
		}

		const ref: ItemRef = {
			id: target?.id ?? null,
			name: targetName,
			image: target?.image ?? null,
			variation,
		};

		if (!target && !args.silent) this.recordMiss(args);
		return ref;
	}

	/** Resolve an internal game ID (Paradise Planning Furniture List).
	 *  Pass `silent: true` when probing multiple categories speculatively. */
	resolveByInternalId(args: {
		sourceCategory: string;
		sourceId: string;
		sourceName: string;
		field: string;
		targetCategory: string;
		internalId: number;
		silent?: boolean;
	}): ItemRef | null {
		const target = this.internalIdIndex.get(args.targetCategory)?.get(args.internalId);
		if (!target) {
			if (!args.silent) {
				this.unresolved.push({
					sourceCategory: args.sourceCategory,
					sourceId: args.sourceId,
					sourceName: args.sourceName,
					field: args.field,
					targetCategory: args.targetCategory,
					targetName: `internalId=${args.internalId}`,
				});
			}
			return null;
		}
		return {
			id: target.id,
			name: "",
			image: target.image,
			variation: target.variation ?? null,
		};
	}

	private recordMiss(args: {
		sourceCategory: string;
		sourceId: string;
		sourceName: string;
		field: string;
		targetCategory: string;
		targetName: string;
		targetVariation?: string | null;
	}): void {
		const allowKey = `${args.sourceCategory}.${args.field}`;
		const allowed = this.allow[allowKey];
		if (allowed?.includes(args.targetName)) return;
		this.unresolved.push({
			sourceCategory: args.sourceCategory,
			sourceId: args.sourceId,
			sourceName: args.sourceName,
			field: args.field,
			targetCategory: args.targetCategory,
			targetName: args.targetName,
			targetVariation: args.targetVariation ?? undefined,
		});
	}

	/** All unresolved refs collected so far. Caller prints or asserts on
	 *  non-empty at end of build. */
	report(): UnresolvedRef[] {
		return this.unresolved.slice();
	}
}

/** Build an ItemRef directly from a pre-resolved target (no lookup
 *  involved). Useful when the importer already has the target row in
 *  hand — e.g. building a ref from a Nookipedia house.music object. */
export function makeItemRef(target: RefTarget | null, name: string, variation?: string | null): ItemRef {
	if (!target) return { id: null, name, image: null, variation: variation ?? null };
	return { id: target.id, name, image: target.image, variation: variation ?? target.variation ?? null };
}

/** Module-level singleton — the default Resolver each importer talks to.
 *  build-data.ts / import-all.ts orchestrates by calling builders in a
 *  dependency order (songs, clothing, etc. first; villagers last) and
 *  reports unresolved refs via `sharedResolver.report()` at the end.
 *
 *  The allowlist is loaded lazily on first use from crossref-allow.json. */
let _shared: Resolver | null = null;
let _allowlistLoaded = false;

export function sharedResolver(): Resolver {
	if (!_shared) _shared = new Resolver();
	if (!_allowlistLoaded) {
		_shared.loadAllowlist("scripts/lib/crossref-allow.json");
		_allowlistLoaded = true;
	}
	return _shared;
}

/** Reset the singleton — useful for tests or when build-data.ts wants a
 *  clean run. */
export function resetSharedResolver(): void {
	_shared = null;
	_allowlistLoaded = false;
}
