// Regenerate src/shared/weather/data.ts from MeteoNook's upstream Rust source.
// Only needed if MeteoNook ever updates its data tables (which it hasn't since
// 2020); the generated output is committed, so this doesn't run in normal
// development.
//
// Usage:
//   git clone https://github.com/Treeki/MeteoNook.git /path/to/MeteoNook
//   node scripts/port-meteonook-data.mjs /path/to/MeteoNook/src/data.rs \
//     > src/shared/weather/data.ts
//
// Afterwards, manually re-add the header comment in data.ts (see its current
// contents as a template).

import { readFileSync } from "node:fs";

const sourcePath = process.argv[2];
if (!sourcePath) {
	console.error("usage: node scripts/port-meteonook-data.mjs <path-to-MeteoNook/src/data.rs>");
	process.exit(1);
}
const rs = readFileSync(sourcePath, "utf8");

const flatNames = [
	"EASTER_DAYS",
	"EASTER_MONTHS",
	"AUGUST_SUNDAYS",
	"FISH_CON_JAN",
	"FISH_CON_APR",
	"FISH_CON_JUL",
	"FISH_CON_OCT",
	"INSECT_CON_JUN_N",
	"INSECT_CON_JUL_N",
	"INSECT_CON_AUG_N",
	"INSECT_CON_SEP_N",
	"INSECT_CON_JAN_S",
	"INSECT_CON_FEB_S",
	"INSECT_CON_NOV_S",
	"INSECT_CON_DEC_S",
];

console.log("// ---------- Calendar lookup tables ----------");
for (const name of flatNames) {
	const re = new RegExp(`pub static ${name}[^=]*=\\s*\\[([^\\]]*)\\]`, "m");
	const m = rs.match(re);
	if (!m) {
		console.error(`MISSING: ${name}`);
		continue;
	}
	const nums = m[1]
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean)
		.map(Number);
	console.log(`export const ${name}: readonly number[] = [${nums.join(",")}]`);
}

// Nested u8 arrays: RATE_LOOKUP_N, RATE_LOOKUP_S (shape [12][31])
console.log("\n// ---------- Daily rate-set lookups ----------");
for (const name of ["RATE_LOOKUP_N", "RATE_LOOKUP_S"]) {
	const idx = rs.indexOf(`pub static ${name}`);
	if (idx < 0) {
		console.error(`MISSING: ${name}`);
		continue;
	}
	// Slice from `= [` (start of actual data) through the final `];`
	const slice = rs.slice(idx);
	const start = slice.indexOf("= [");
	// Find the closing `];` AFTER the data start — otherwise we'd hit the `];`
	// inside the type declaration (e.g. `[[u8;31];12]`).
	const end = slice.indexOf("];", start);
	const body = slice.slice(start + 3, end);
	// Extract each inner row
	const rows = [...body.matchAll(/\[([^[\]]*)\]/g)].map((mm) =>
		mm[1]
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean)
			.map(Number),
	);
	// First match is the outer; rows are indices 0..11
	console.log(`export const ${name}: readonly (readonly number[])[] = [`);
	for (const row of rows) console.log(`  [${row.join(",")}],`);
	console.log("]");
}

// RATE_MAPS [40][100]
console.log("\n// ---------- Pattern rate maps ----------");
{
	const idx = rs.indexOf("pub static RATE_MAPS");
	const slice = rs.slice(idx);
	const start = slice.indexOf("= [");
	// Find the closing `];` AFTER the data start — otherwise we'd hit the `];`
	// inside the type declaration (e.g. `[[u8;31];12]`).
	const end = slice.indexOf("];", start);
	const body = slice.slice(start + 3, end);
	const rows = [...body.matchAll(/\[([^[\]]*)\]/g)].map((mm) =>
		mm[1]
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean)
			.map(Number),
	);
	console.log(`export const RATE_MAPS: readonly (readonly number[])[] = [`);
	for (const row of rows) console.log(`  [${row.join(",")}],`);
	console.log("]");
}

// PATTERNS [34][24] of Weather — alphabetic aliases need mapping
// F=Clear(0) C=Sunny(1) O=Cloudy(2) RC=RainClouds(3) R=Rain(4) HR=HeavyRain(5)
const WMAP = { F: 0, C: 1, O: 2, RC: 3, R: 4, HR: 5 };
console.log("\n// ---------- Hourly weather per pattern ----------");
{
	const idx = rs.indexOf("pub static PATTERNS");
	const slice = rs.slice(idx);
	const start = slice.indexOf("= [");
	// Find the closing `];` AFTER the data start — otherwise we'd hit the `];`
	// inside the type declaration (e.g. `[[u8;31];12]`).
	const end = slice.indexOf("];", start);
	const body = slice.slice(start + 3, end);
	// Strip line comments (`// ...`) so they don't interfere with row parsing
	const stripped = body.replace(/\/\/[^\n]*/g, "");
	const rows = [...stripped.matchAll(/\[([^[\]]*)\]/g)].map((mm) =>
		mm[1]
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean)
			.map((tok) => {
				if (!(tok in WMAP)) throw new Error(`Unknown Weather token: ${tok}`);
				return WMAP[tok];
			}),
	);
	console.log(`export const PATTERNS: readonly (readonly number[])[] = [`);
	for (const row of rows) console.log(`  [${row.join(",")}],`);
	console.log("]");
}
