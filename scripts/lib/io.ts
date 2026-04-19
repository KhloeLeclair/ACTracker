/** Low-level I/O helpers: xlsx reading, Nookipedia JSON loading, image key
 *  building, SQL emission. Moved out of the old scripts/import-utils.ts
 *  so every importer sources them from one place. */

import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import type { ImportedItem } from "./types";

let _workbook: XLSX.WorkBook | null = null;

export function getWorkbook(): XLSX.WorkBook {
	if (!_workbook) {
		const buf = readFileSync("Data.xlsx");
		// `cellFormula: true` preserves the IMAGE("…") formulas on image
		// columns. Without it the formulas are dropped and we only see the
		// computed value (always "" since Google Sheets' IMAGE renders as an
		// image, not text). Preserving the formula lets parseImageFormula
		// pull out the real CDN path — including the per-row subdirectory,
		// which the flat "Filename" column doesn't capture (e.g. plant
		// storage icons live in GardeningIcon, not FtrIcon).
		_workbook = XLSX.read(buf, { cellFormula: true });
	}
	return _workbook;
}

/** Read a sheet by name. Image columns that hold IMAGE("url") formulas are
 *  surfaced as the raw URL string (sheet_to_json normally returns "" for
 *  those cells because the formula's computed value is empty). Throws if
 *  the sheet doesn't exist — typos should fail loud. */
export function readSheet(name: string): Record<string, unknown>[] {
	const wb = getWorkbook();
	const sheet = wb.Sheets[name];
	if (!sheet) {
		throw new Error(`Sheet "${name}" not found. Available: ${wb.SheetNames.join(", ")}`);
	}
	const range = XLSX.utils.decode_range(sheet["!ref"]!);
	// Walk every formula cell; if the formula is IMAGE("…"), overwrite the
	// cell's value with the URL so sheet_to_json can see it.
	for (let r = range.s.r; r <= range.e.r; r++) {
		for (let c = range.s.c; c <= range.e.c; c++) {
			const addr = XLSX.utils.encode_cell({ r, c });
			const cell = sheet[addr] as XLSX.CellObject | undefined;
			if (!cell?.f) continue;
			const url = extractImageFormulaUrl(cell.f);
			if (url) {
				cell.v = url;
				cell.t = "s";
				cell.w = url;
			}
		}
	}
	return XLSX.utils.sheet_to_json(sheet);
}

/** Extract the URL argument from a Google-Sheets IMAGE formula. Accepts
 *  both `IMAGE("url")` and `image("url")` (Construction rows use the
 *  lowercase form). Returns null if the formula isn't an IMAGE call. */
function extractImageFormulaUrl(formula: string): string | null {
	const m = formula.match(/^\s*IMAGE\s*\(\s*"([^"]+)"/i);
	return m ? m[1] : null;
}

/** Parse a catalogue.ac image URL into its CDN subdirectory and filename
 *  stem (no `.png`). Returns null for URLs that don't live under
 *  nh-cdn.catalogue.ac (e.g. Construction rows that point at the legacy
 *  acnhcdn drivesync path — those have to fall back to the Filename
 *  column). */
export function parseImageFormula(
	url: string | null | undefined,
): { subdir: string; filename: string; key: string } | null {
	if (!url) return null;
	const m = url.match(/nh-cdn\.catalogue\.ac\/([^/]+)\/([^/]+?)\.png$/i);
	if (!m) return null;
	const subdir = m[1];
	const filename = m[2];
	return { subdir, filename, key: `${subdir}/${filename}` };
}

const NOOKIPEDIA_DIR = "scripts/nookipedia-data";

/** Load a Nookipedia JSON dump by basename (without `.json`). Throws if
 *  the file doesn't exist so missing fetches fail fast. */
export function loadNookipedia<T>(file: string): T {
	return JSON.parse(readFileSync(`${NOOKIPEDIA_DIR}/${file}.json`, "utf8"));
}

/** Build a path-only image key (the CDN subdirectory is prepended at
 *  render time by itemImageUrl in src/shared/item-image.ts). Returns null
 *  for empty, "NA", or null/undefined filenames. */
export function imageKey(filename: unknown, subdir?: string): string | null {
	if (filename === null || filename === undefined) return null;
	const s = String(filename).trim();
	if (!s || s === "NA") return null;
	return subdir ? `${subdir}/${s}` : s;
}

/** Slugify a name for use as a fallback ID. */
export function slugify(name: string): string {
	return name
		.toLowerCase()
		.replace(/['']/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

/** Compose a stable item ID. Prefers `{category}-{internalId}` when an
 *  internal ID is present; falls back to a slug of the name. */
export function makeId(category: string, internalId: unknown, name: string): string {
	if (
		internalId !== undefined &&
		internalId !== null &&
		internalId !== "" &&
		internalId !== "NA"
	) {
		return `${category}-${internalId}`;
	}
	return `${category}-${slugify(name)}`;
}

/** ID for an individual variant (when we spread per-variant like clothing).
 *  `{category}-{internalId}-{variantId}`. */
export function makeVariantId(category: string, internalId: unknown, variantId: unknown, fallbackName: string): string {
	const ok = (v: unknown): boolean =>
		v !== undefined && v !== null && v !== "" && v !== "NA";
	if (ok(internalId) && ok(variantId)) return `${category}-${internalId}-${variantId}`;
	if (ok(internalId)) return `${category}-${internalId}`;
	return `${category}-${slugify(fallbackName)}`;
}

export function escapeSQL(val: unknown): string {
	if (val === null || val === undefined) return "NULL";
	if (typeof val === "number") return String(val);
	if (typeof val === "object") return `'${JSON.stringify(val).replace(/'/g, "''")}'`;
	return `'${String(val).replace(/'/g, "''")}'`;
}

/** Emit INSERT SQL for a batch of items. Tags are no longer written to the
 *  `item_tags` lookup table — the client derives them from `data` via
 *  `src/shared/tag-schema.ts`. The table itself is kept in the schema in
 *  case a future server-side filter route wants to re-populate it. */
export function generateSQL(items: ImportedItem[]): string {
	const lines: string[] = [];
	for (const item of items) {
		lines.push(
			`INSERT OR REPLACE INTO items (id, category, name, image, data) VALUES (${escapeSQL(item.id)}, ${escapeSQL(item.category)}, ${escapeSQL(item.name)}, ${escapeSQL(item.image)}, ${escapeSQL(item.data)});`,
		);
	}
	return lines.join("\n");
}
