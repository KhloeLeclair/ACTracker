/** Helpers for splitting multi-value spreadsheet columns (Color 1 / Color 2
 *  pairs, semicolon-delimited Sources, 6-pair recipe material columns,
 *  etc.) into deduped arrays. Used by every importer so the same column
 *  is tokenized the same way regardless of which sheet it came from. */

import { isNA, toInt, toStr } from "./coerce";

/** Canonical Source name fixes. Some Source tokens show up under multiple
 *  spellings in the spreadsheet; we pin them to one. */
const SOURCE_ALIASES: Record<string, string> = {
	"redd's co-op raffle": "Redd's Raffle",
};

function splitSemicolons(raw: unknown): string[] {
	if (isNA(raw)) return [];
	return String(raw)
		.split(";")
		.map((p) => p.trim())
		.filter(Boolean);
}

function dedupe<T>(arr: T[]): T[] {
	const seen = new Set<T>();
	const out: T[] = [];
	for (const item of arr) {
		if (seen.has(item)) continue;
		seen.add(item);
		out.push(item);
	}
	return out;
}

/** Merge multiple `Color 1` / `Color 2` columns into one deduped array.
 *  Filters out "None", "NA", and empty strings. */
export function parseColors(row: Record<string, unknown>): string[] {
	const picks = [row["Color 1"], row["Color 2"]]
		.map((c) => toStr(c))
		.filter((c): c is string => !!c && c.toLowerCase() !== "none");
	return dedupe(picks);
}

/** Merge `Style 1` + `Style 2` into a deduped array. Filters "None". */
export function parseStyles(row: Record<string, unknown>): string[] {
	const picks = [row["Style 1"], row["Style 2"]]
		.map((c) => toStr(c))
		.filter((c): c is string => !!c && c.toLowerCase() !== "none");
	return dedupe(picks);
}

/** Merge `HHA Concept 1` + `HHA Concept 2` into a deduped array, filtering
 *  "None". Kept as free-form strings (the vocabulary is large enough that
 *  treating them as an enum would be brittle). */
export function parseHhaConcepts(row: Record<string, unknown>): string[] {
	const picks = [row["HHA Concept 1"], row["HHA Concept 2"]]
		.map((c) => toStr(c))
		.filter((c): c is string => !!c && c.toLowerCase() !== "none");
	return dedupe(picks);
}

/** Parse the `Source` column (semicolon-delimited) into normalized source
 *  tokens. Deduplicates and canonicalizes via SOURCE_ALIASES. */
export function parseSources(raw: unknown): string[] {
	const parts = splitSemicolons(raw);
	const out = parts.map((p) => SOURCE_ALIASES[p.toLowerCase()] ?? p);
	return dedupe(out);
}

/** Parse the `Season/Event` column. Splits on `;`, strips numbered repeat
 *  markers like `(1)`, `(2)` and seasonal-instance markers like `(Spring)`.
 *  Dedupes. Examples:
 *    "Easter (1); Easter (2)" → ["Easter"]
 *    "Fireworks (Spring)" → ["Fireworks"]
 *    "Maple Leaves" → ["Maple Leaves"]
 */
export function parseEvents(raw: unknown): string[] {
	const parts = splitSemicolons(raw);
	const cleaned: string[] = [];
	for (const p of parts) {
		const norm = p
			.replace(/\s*\(\d+\)$/, "")
			.replace(/\s*\((?:Spring|Summer|Fall|Autumn|Winter)\)$/i, "")
			.trim();
		if (norm) cleaned.push(norm);
	}
	return dedupe(cleaned);
}

/** Parse a semicolon-delimited list of clothing label themes (the wiki
 *  delivers these as an array already, but the xlsx delivers a string).
 *  Free-form strings — 160+ unique values. */
export function parseLabelThemes(raw: unknown): string[] {
	if (Array.isArray(raw)) {
		return dedupe(raw.map((r) => String(r).trim()).filter(Boolean));
	}
	return dedupe(splitSemicolons(raw));
}

/** Parse the up-to-6 Material/#N paired columns on the Recipes sheet into
 *  a materials list. Skips missing pairs. Returns `{name, count}[]`. */
export function parseMaterials(row: Record<string, unknown>): Array<{ name: string; count: number }> {
	const out: Array<{ name: string; count: number }> = [];
	for (let i = 1; i <= 6; i++) {
		const name = toStr(row[`Material ${i}`]);
		const count = toInt(row[`#${i}`]);
		if (!name) continue;
		out.push({ name, count: count ?? 1 });
	}
	return out;
}

/** Parse a semicolon-delimited Furniture List of internal IDs (Paradise
 *  Planning). Returns numbers, not strings. */
export function parseIdList(raw: unknown): number[] {
	return splitSemicolons(raw)
		.map((s) => Number.parseInt(s, 10))
		.filter((n) => Number.isFinite(n));
}
