/** Scalar type coercion helpers. One place to turn spreadsheet/API strings
 *  into their proper TS types. Every importer should go through these
 *  instead of inlining their own "val === 'NA' ? null : Number(val)" logic.
 */

/** Empty / NA / null-ish sentinels that should all map to `null`. */
const NA_VALUES = new Set(["", "NA", "N/A", "null", "undefined", "None", "-"]);

/** True when the raw cell is considered missing/empty. */
export function isNA(raw: unknown): boolean {
	if (raw === null || raw === undefined) return true;
	if (typeof raw === "number") return Number.isNaN(raw);
	if (typeof raw === "string") return NA_VALUES.has(raw.trim());
	return false;
}

/** Parse Yes/No (case-insensitive) plus common boolean-y aliases. Returns
 *  null for empty/NA inputs; returns null (with no error) for inputs that
 *  don't match any known variant — caller should distinguish ambiguous
 *  vs. unknown if it matters. */
export function toBool(raw: unknown): boolean | null {
	if (isNA(raw)) return null;
	if (typeof raw === "boolean") return raw;
	const s = String(raw).trim().toLowerCase();
	if (s === "yes" || s === "true" || s === "1" || s === "y") return true;
	if (s === "no" || s === "false" || s === "0" || s === "n") return false;
	return null;
}

/** Parse an integer. Strips commas and whitespace. Accepts numeric input
 *  directly. Returns null for NA/empty/"NFS" (not for sale) and for any
 *  input that doesn't parse as an integer. */
export function toInt(raw: unknown): number | null {
	if (isNA(raw)) return null;
	if (typeof raw === "number") return Number.isInteger(raw) ? raw : Math.trunc(raw);
	const s = String(raw).trim().replace(/,/g, "");
	if (s === "NFS" || s === "") return null;
	const n = Number.parseInt(s, 10);
	return Number.isFinite(n) ? n : null;
}

/** Parse a floating-point number. Same semantics as toInt but preserves
 *  fractional values (used for furniture `height`). */
export function toFloat(raw: unknown): number | null {
	if (isNA(raw)) return null;
	if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
	const s = String(raw).trim().replace(/,/g, "");
	if (s === "NFS" || s === "") return null;
	const n = Number.parseFloat(s);
	return Number.isFinite(n) ? n : null;
}

/** Normalize a possibly-NA string to either a trimmed non-empty string or
 *  null. Used whenever we want to persist a free-form value verbatim but
 *  not store empty strings. */
export function toStr(raw: unknown): string | null {
	if (isNA(raw)) return null;
	const s = String(raw).trim();
	return s === "" ? null : s;
}

/** Parse a "M/D" birthday string ("8/11") into a {month, day} tuple.
 *  Returns null on malformed or NA input. Uses spreadsheet's U.S. order
 *  (month first, then day). */
export function toBirthday(raw: unknown): { month: number; day: number } | null {
	if (isNA(raw)) return null;
	const s = String(raw).trim();
	const m = s.match(/^(\d{1,2})\/(\d{1,2})$/);
	if (!m) return null;
	const month = Number.parseInt(m[1], 10);
	const day = Number.parseInt(m[2], 10);
	if (month < 1 || month > 12 || day < 1 || day > 31) return null;
	return { month, day };
}

/** Parse a 6-digit hex color string like "#fe8885" or "fe8885" into a
 *  canonical lowercase "#rrggbb" form. Returns null on any other input. */
export function toHexColor(raw: unknown): string | null {
	if (isNA(raw)) return null;
	const s = String(raw).trim().toLowerCase();
	const m = s.match(/^#?([0-9a-f]{6})$/);
	return m ? `#${m[1]}` : null;
}

/** Parse a "WxL" size string ("1x1", "2x3", "0.5x0.5") into {width, length}
 *  floats. Common on furniture, clothing, artwork. Returns null on any
 *  unrecognized shape (including "NA"). */
export function toSize(raw: unknown): { width: number; length: number } | null {
	if (isNA(raw)) return null;
	const s = String(raw).trim().toLowerCase();
	const m = s.match(/^(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)$/);
	if (!m) return null;
	return { width: Number.parseFloat(m[1]), length: Number.parseFloat(m[2]) };
}

/** Parse a 12-hour "H AM – H PM" spread into a {startHour, endHour} pair
 *  in 24-hour form. Input uses an en-dash (–) per the Data.xlsx
 *  convention. Returns `{ startHour: 0, endHour: 24 }` for "All day"
 *  and null for unparseable input. */
export function toTimeRange(
	raw: unknown,
): { startHour: number; endHour: number } | null {
	if (isNA(raw)) return null;
	const s = String(raw).trim().toLowerCase();
	if (s === "all day") return { startHour: 0, endHour: 24 };
	const m = s.match(/^(\d{1,2})\s*(am|pm)\s*[–\-]\s*(\d{1,2})\s*(am|pm)$/i);
	if (!m) return null;
	const hr = (h: string, ampm: string): number => {
		const n = Number.parseInt(h, 10) % 12;
		return ampm.toLowerCase() === "pm" ? n + 12 : n;
	};
	return { startHour: hr(m[1], m[2]), endHour: hr(m[3], m[4]) };
}

/** Parse a "Feb 25 – May 31" date range into start/end month-day tuples.
 *  Used for seasonal event windows on the Seasons and Events sheet. */
export function toDateRange(
	raw: unknown,
): { start: { month: number; day: number }; end: { month: number; day: number } } | null {
	if (isNA(raw)) return null;
	const s = String(raw).trim();
	const m = s.match(/^([A-Za-z]+)\s+(\d{1,2})\s*[–\-]\s*([A-Za-z]+)\s+(\d{1,2})$/);
	if (!m) return null;
	const months: Record<string, number> = {
		jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
		jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
	};
	const sm = months[m[1].slice(0, 3).toLowerCase()];
	const em = months[m[3].slice(0, 3).toLowerCase()];
	if (!sm || !em) return null;
	return {
		start: { month: sm, day: Number.parseInt(m[2], 10) },
		end: { month: em, day: Number.parseInt(m[4], 10) },
	};
}
