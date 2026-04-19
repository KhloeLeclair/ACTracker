import { deriveTags } from "./tag-schema";
import type { GameItem } from "./types";

/** Lightweight item search that runs identically in the browser (against
 *  the in-memory catalog loaded by `useItemStore`) and on the server (when
 *  a route needs to combine a search query with friend/village joins).
 *
 *  Query grammar:
 *
 *    word               — substring match against the item name (lowercased)
 *    word1 word2        — AND of word1 AND word2 in the name
 *    "two words"        — single substring (spaces inside quotes are kept)
 *    -word              — exclude items whose name contains `word`
 *    kind:value         — items tagged {kind, value} (case-insensitive)
 *    kind:v1,v2         — items tagged with v1 OR v2 (within the same kind)
 *    kind:"two words"   — value with spaces, quoted
 *    -kind:value        — items NOT tagged that way
 *    category:bug       — items in the bug category (`category` is special)
 *
 *  Multiple clauses are ANDed together. There is no OR between clauses;
 *  the comma-list inside a single clause is the only OR mechanism.
 *
 *  Example:
 *    `color:green,blue theme:fancy -color:white living room`
 *  → green-or-blue, fancy theme, not white, name contains both "living"
 *    and "room". */

/** Index built once from the catalog and reused across queries. Build is
 *  O(n × tagsPerItem) and the resulting structure is small enough to keep
 *  in memory (<5 MB even with the full 11k-item catalog).
 *
 *  Sets are deliberately mutable so the index can be incrementally
 *  extended at runtime when the items store loads a new category. */
export interface ItemSearchIndex {
	/** id → item */
	items: Map<string, GameItem>;
	/** kind → value (lowercased) → set of item ids */
	tags: Map<string, Map<string, Set<string>>>;
	/** id → derived tag list (lowercased values). Mirrors the contents of
	 *  `tags` from the item's perspective — used by code that needs to ask
	 *  "does item X carry tag Y?" without scanning the inverted index. */
	itemTags: Map<string, Array<{ kind: string; value: string }>>;
	/** id → lowercased name (for substring search) */
	names: Map<string, string>;
	/** id → category (so the special `category:` operator and category
	 *  scoping can be implemented without re-reading the items map) */
	categories: Map<string, string>;
	/** All item IDs pre-sorted by name. Rebuilt by `rebuildSortOrder` after
	 *  bulk indexing so `search` can iterate in order without sorting. */
	sortedIds: string[];
	/** Set to true when sortedIds is stale and needs rebuilding. */
	_sortDirty: boolean;
}

export function createIndex(): ItemSearchIndex {
	return {
		items: new Map(),
		tags: new Map(),
		itemTags: new Map(),
		names: new Map(),
		categories: new Map(),
		sortedIds: [],
		_sortDirty: false,
	};
}

/** Rebuild the pre-sorted ID list. Called automatically by `search`
 *  when the index has been mutated since the last sort. */
function ensureSortOrder(index: ItemSearchIndex) {
	if (!index._sortDirty) return;
	index.sortedIds = [...index.items.keys()].sort((a, b) => {
		const na = index.names.get(a) ?? "";
		const nb = index.names.get(b) ?? "";
		return na.localeCompare(nb);
	});
	index._sortDirty = false;
}

/** Add (or replace) one item in the index, including its tags. Safe to
 *  call repeatedly with the same id — existing tag entries get overwritten
 *  by the new item's tags. */
export function indexItem(index: ItemSearchIndex, item: GameItem) {
	index.items.set(item.id, item);
	index.names.set(item.id, item.name.toLowerCase());
	index.categories.set(item.id, item.category);
	index._sortDirty = true;
	const derived = deriveTags(item);
	if (derived.length === 0) {
		index.itemTags.delete(item.id);
		return;
	}
	const itemTagList: Array<{ kind: string; value: string }> = [];
	for (const tag of derived) {
		const value = tag.value.toLowerCase();
		const kindMap = getOrCreate(index.tags, tag.kind, () => new Map<string, Set<string>>());
		const valueSet = getOrCreate(kindMap, value, () => new Set<string>());
		valueSet.add(item.id);
		itemTagList.push({ kind: tag.kind, value });
	}
	index.itemTags.set(item.id, itemTagList);
}

/** Bulk index a category's items — convenience for the items store's
 *  fetchCategory path. */
export function indexItems(index: ItemSearchIndex, items: Iterable<GameItem>) {
	for (const item of items) indexItem(index, item);
}

// ── Parser ──────────────────────────────────────────────────────────────

type Clause =
	| { type: "tag"; kind: string; values: string[]; negated: boolean }
	| { type: "category"; values: string[]; negated: boolean }
	| { type: "text"; words: string[]; negated: boolean };

export interface ParsedQuery {
	clauses: Clause[];
	/** True when the query has no clauses at all — caller should typically
	 *  return the unfiltered candidate set (e.g. all items in a category). */
	empty: boolean;
}

const EMPTY_QUERY: ParsedQuery = { clauses: [], empty: true };

/** Whitespace-separated tokenizer that respects double-quoted spans, so
 *  `theme:"living room"` and `red dress` parse as one and two tokens
 *  respectively. The quotes themselves are stripped from the token. */
function tokenize(raw: string): string[] {
	const out: string[] = [];
	let i = 0;
	while (i < raw.length) {
		while (i < raw.length && /\s/.test(raw[i])) i++;
		if (i >= raw.length) break;
		let token = "";
		let inQuote = false;
		while (i < raw.length) {
			const ch = raw[i];
			if (ch === '"') {
				inQuote = !inQuote;
				i++;
				continue;
			}
			if (!inQuote && /\s/.test(ch)) break;
			token += ch;
			i++;
		}
		if (token) out.push(token);
	}
	return out;
}

/** Pull just the free-text portion of a parsed query back out as a plain
 *  string. Useful for federated search flows where the client runs tag
 *  operators against the static catalog but still needs to send a
 *  simple text query to the server for village/friend name matching.
 *  Negated text clauses are skipped — the server can't negate LIKE
 *  efficiently and it'd filter out every village name anyway. */
export function extractTextQuery(parsed: ParsedQuery): string {
	const words: string[] = [];
	for (const clause of parsed.clauses) {
		if (clause.type === "text" && !clause.negated) {
			words.push(...clause.words);
		}
	}
	return words.join(" ");
}

/** True when the query uses any tag or category operator. Callers that
 *  federate to non-tagged data sources (village/friend name search)
 *  can use this as a strong "user is item-searching, skip me" signal —
 *  villages and friends don't carry tags so a query like `color:red` is
 *  unambiguously an item-search, even if it happens to share a word
 *  with a village name. */
export function hasTagClauses(parsed: ParsedQuery): boolean {
	for (const clause of parsed.clauses) {
		if (clause.type !== "text") return true;
	}
	return false;
}

export function parseQuery(raw: string): ParsedQuery {
	if (!raw || !raw.trim()) return EMPTY_QUERY;

	const tokens = tokenize(raw);
	const clauses: Clause[] = [];
	const positiveText: string[] = [];
	const negativeText: string[] = [];

	for (const token of tokens) {
		let t = token;
		let negated = false;
		if (t.startsWith("-") && t.length > 1) {
			negated = true;
			t = t.slice(1);
		}

		const colon = t.indexOf(":");
		if (colon > 0) {
			const kind = t.slice(0, colon).toLowerCase();
			const rawValues = t.slice(colon + 1);
			const values = rawValues
				.split(",")
				.map((v) => v.trim().toLowerCase())
				.filter(Boolean);
			if (values.length === 0) continue;
			if (kind === "category") {
				clauses.push({ type: "category", values, negated });
			} else if (kind === "name") {
				// Treat `name:foo` as another way to name-search.
				if (negated) negativeText.push(...values);
				else positiveText.push(...values);
			} else {
				clauses.push({ type: "tag", kind, values, negated });
			}
		} else {
			const word = t.toLowerCase();
			if (negated) negativeText.push(word);
			else positiveText.push(word);
		}
	}

	if (positiveText.length) clauses.push({ type: "text", words: positiveText, negated: false });
	if (negativeText.length) clauses.push({ type: "text", words: negativeText, negated: true });

	return { clauses, empty: clauses.length === 0 };
}

// ── Evaluator ───────────────────────────────────────────────────────────

export interface SearchOptions {
	/** Restrict the search to a single category. When set, the candidate
	 *  set starts as just that category's items instead of the whole
	 *  catalog — much cheaper than scanning everything for a category-
	 *  scoped page like Collection. */
	category?: string;
	/** Maximum results to return. Useful for autocomplete / global search
	 *  where 50 is more than enough. */
	limit?: number;
}

/** Run a parsed query against an index and return matching item IDs in
 *  name-sorted order. */
export function search(
	index: ItemSearchIndex,
	query: ParsedQuery,
	opts: SearchOptions = {},
): string[] {
	const t0 = typeof performance !== "undefined" ? performance.now() : 0;

	let candidates: Set<string>;
	if (opts.category) {
		candidates = new Set<string>();
		for (const [id, cat] of index.categories) {
			if (cat === opts.category) candidates.add(id);
		}
	} else {
		candidates = new Set(index.items.keys());
	}

	const tCandidates = typeof performance !== "undefined" ? performance.now() : 0;

	for (const clause of query.clauses) {
		candidates = applyClause(index, candidates, clause);
		if (candidates.size === 0) break;
	}

	const tFilter = typeof performance !== "undefined" ? performance.now() : 0;

	// Walk the pre-sorted ID list and pick out matches — O(n) scan of
	// the sorted array instead of O(k log k) sort of the result set.
	// The sort order is built once after indexing and reused across all
	// subsequent queries.
	ensureSortOrder(index);
	let result: string[];
	if (candidates.size === index.items.size) {
		// No filtering happened — return the whole sorted list
		result = opts.limit ? index.sortedIds.slice(0, opts.limit) : [...index.sortedIds];
	} else {
		result = [];
		const limit = opts.limit ?? Number.MAX_SAFE_INTEGER;
		for (const id of index.sortedIds) {
			if (candidates.has(id)) {
				result.push(id);
				if (result.length >= limit) break;
			}
		}
	}

	const tCollect = typeof performance !== "undefined" ? performance.now() : 0;

	if (typeof performance !== "undefined" && (tCollect - t0) > 1) {
		console.debug(
			`[item-search] ${candidates.size}/${index.items.size} hits in ${(tCollect - t0).toFixed(1)}ms` +
			` (candidates ${(tCandidates - t0).toFixed(1)}ms, filter ${(tFilter - tCandidates).toFixed(1)}ms, collect ${(tCollect - tFilter).toFixed(1)}ms)`,
		);
	}

	return result;
}

/** Convenience: parse + search in one call. */
export function searchItems(
	index: ItemSearchIndex,
	rawQuery: string,
	opts: SearchOptions = {},
): GameItem[] {
	const parsed = parseQuery(rawQuery);
	if (parsed.empty && !opts.category) {
		// Empty query with no category narrowing → return everything
		// in pre-sorted order.
		ensureSortOrder(index);
		const all: GameItem[] = [];
		for (const id of index.sortedIds) {
			const item = index.items.get(id);
			if (item) all.push(item);
			if (opts.limit && all.length >= opts.limit) break;
		}
		return all;
	}
	const ids = search(index, parsed, opts);
	const items: GameItem[] = [];
	for (const id of ids) {
		const item = index.items.get(id);
		if (item) items.push(item);
	}
	return items;
}

function applyClause(
	index: ItemSearchIndex,
	candidates: Set<string>,
	clause: Clause,
): Set<string> {
	switch (clause.type) {
		case "tag": {
			const valueMap = index.tags.get(clause.kind);
			const matched = new Set<string>();
			if (valueMap) {
				for (const value of clause.values) {
					const ids = valueMap.get(value);
					if (ids) for (const id of ids) matched.add(id);
				}
			}
			return clause.negated ? difference(candidates, matched) : intersect(candidates, matched);
		}
		case "category": {
			const matched = new Set<string>();
			const valueSet = new Set(clause.values);
			for (const id of candidates) {
				const cat = index.categories.get(id);
				if (cat && valueSet.has(cat)) matched.add(id);
			}
			return clause.negated ? difference(candidates, matched) : matched;
		}
		case "text": {
			const matched = new Set<string>();
			for (const id of candidates) {
				const name = index.names.get(id) ?? "";
				let ok = true;
				for (const word of clause.words) {
					if (!name.includes(word)) {
						ok = false;
						break;
					}
				}
				if (ok) matched.add(id);
			}
			return clause.negated ? difference(candidates, matched) : matched;
		}
	}
}

// ── Introspection (for autocomplete) ────────────────────────────────────

/** Every tag kind currently present in the index, sorted alphabetically.
 *  Used by the search box autocomplete to suggest operator prefixes. */
export function listTagKinds(index: ItemSearchIndex): string[] {
	return [...index.tags.keys()].sort();
}

/** Tag kinds that have at least one item in the given category. Cheaper
 *  than scanning the full tag map, and more relevant for per-page
 *  suggestions (we don't want `fossil_group:` to show up when the user
 *  is browsing clothing). */
export function listTagKindsForCategory(
	index: ItemSearchIndex,
	category: string,
): string[] {
	const out = new Set<string>();
	for (const [id, cat] of index.categories) {
		if (cat !== category) continue;
		const tags = index.itemTags.get(id);
		if (!tags) continue;
		for (const tag of tags) out.add(tag.kind);
	}
	return [...out].sort();
}

/** Tag kinds relevant to a set of categories — union of all kinds across
 *  the given categories. Suitable for parent tree nodes that span multiple
 *  item categories. */
export function listTagKindsForCategories(
	index: ItemSearchIndex,
	categories: string[],
): string[] {
	const catSet = new Set(categories);
	const out = new Set<string>();
	for (const [id, cat] of index.categories) {
		if (!catSet.has(cat)) continue;
		const tags = index.itemTags.get(id);
		if (!tags) continue;
		for (const tag of tags) out.add(tag.kind);
	}
	return [...out].sort();
}

/** Every tag value in a given kind, optionally filtered by a case-insensitive
 *  prefix. Returned values use the lowercased form that lives in the index —
 *  callers rendering them for display may want to preserve that or title-case
 *  as they see fit. */
export function listTagValues(
	index: ItemSearchIndex,
	kind: string,
	prefix?: string,
): string[] {
	const kindMap = index.tags.get(kind);
	if (!kindMap) return [];
	const all = [...kindMap.keys()];
	if (!prefix) return all.sort();
	const p = prefix.toLowerCase();
	return all.filter((v) => v.startsWith(p)).sort();
}

/** Count how many items in the given set carry each value for a tag kind.
 *  Returns a Map<value, count> for rendering badge counts on filter pills. */
export function tagValueCounts(
	index: ItemSearchIndex,
	kind: string,
	candidateIds: Set<string>,
): Map<string, number> {
	const kindMap = index.tags.get(kind);
	if (!kindMap) return new Map();
	const out = new Map<string, number>();
	for (const [value, ids] of kindMap) {
		let count = 0;
		for (const id of ids) {
			if (candidateIds.has(id)) count++;
		}
		if (count > 0) out.set(value, count);
	}
	return out;
}

// ── Set helpers ─────────────────────────────────────────────────────────

function intersect(a: Set<string>, b: Set<string>): Set<string> {
	// Iterate the smaller set for O(min(|a|, |b|)) rather than O(|a|).
	const [small, large] = a.size <= b.size ? [a, b] : [b, a];
	const out = new Set<string>();
	for (const id of small) {
		if (large.has(id)) out.add(id);
	}
	return out;
}

function difference(a: Set<string>, b: Set<string>): Set<string> {
	const out = new Set<string>();
	for (const id of a) {
		if (!b.has(id)) out.add(id);
	}
	return out;
}

function getOrCreate<K, V>(map: Map<K, V>, key: K, factory: () => V): V {
	let val = map.get(key);
	if (!val) {
		val = factory();
		map.set(key, val);
	}
	return val;
}
