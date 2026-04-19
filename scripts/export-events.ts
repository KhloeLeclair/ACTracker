/** Build `src/client/lib/events-data.json` from the "Seasons and Events"
 *  sheet in Data.xlsx, enriched with the set of `season_event` tag values
 *  each event covers on items.
 *
 *  The tag-value map is what the dashboard uses to turn event cards into
 *  collection-page filter links. Not every event has associated items
 *  (calendar seasons, personal dates like "Birthday"), so events with an
 *  empty `tagValues` array should render as non-clickable.
 *
 *  Matching rule (case-insensitive):
 *    - exact match:           tag === event.name
 *    - parenthetical variant: tag starts with `${event.name} (`
 *  That covers "Bunny Day" → ["Bunny Day", "Bunny Day (days before)"] and
 *  "Spring" → ["Spring", "Spring (shopping)"] without hand-authoring.
 *
 *  Exports `buildEvents(items)` for use inside the main build pipeline
 *  (see scripts/build-data.ts), and runs as a CLI for standalone use.
 */

import { readFileSync, writeFileSync } from "node:fs";
import * as XLSX from "xlsx";
import type { ImportedItem } from "./lib";

const EVENTS_OUT = "src/client/lib/events-data.json";

export interface EventEntry {
	name: string;
	displayName: string;
	type: string;
	dates: Record<string, { nh: string | null; sh: string | null }>;
	sortDate: string | null;
	dateVariesByYear: boolean;
	startTime: string | null;
	endTime: string | null;
	/** Raw `season_event` values this event covers on items. When empty
	 *  the event has no matching collectible tags and the UI should render
	 *  it as non-clickable. */
	tagValues: string[];
}

/** Pull the raw event rows from the xlsx sheet — no tag enrichment yet. */
function readEventRows(): Omit<EventEntry, "tagValues">[] {
	const wb = XLSX.read(readFileSync("Data.xlsx"));
	const rows = XLSX.utils.sheet_to_json(wb.Sheets["Seasons and Events"]) as Record<
		string,
		unknown
	>[];

	const events: Omit<EventEntry, "tagValues">[] = [];
	for (const row of rows) {
		const name = String(row.Name ?? "");
		if (!name) continue;

		const dates: Record<string, { nh: string | null; sh: string | null }> = {};
		for (const key of Object.keys(row)) {
			const match = key.match(/^(\d{4}) (NH|SH)$/);
			if (match) {
				const year = match[1];
				const hem = match[2].toLowerCase() as "nh" | "sh";
				if (!dates[year]) dates[year] = { nh: null, sh: null };
				const val = row[key];
				dates[year][hem] = val && val !== "NA" ? String(val) : null;
			}
		}

		events.push({
			name,
			displayName: String(row["Display Name"] ?? name),
			type: String(row.Type ?? ""),
			dates,
			sortDate: row["Sort Date"] ? String(row["Sort Date"]) : null,
			dateVariesByYear: row["Date Varies by Year"] === "Yes",
			startTime:
				row["Start Time"] && row["Start Time"] !== "NA" ? String(row["Start Time"]) : null,
			endTime: row["End Time"] && row["End Time"] !== "NA" ? String(row["End Time"]) : null,
		});
	}
	return events;
}

/** Collect every unique `season_event` string present on any item. Original
 *  casing is preserved — the filter links lowercase at use-time to match
 *  the lowercasing the tag index does when storing. */
function collectSeasonEventValues(items: ImportedItem[]): string[] {
	const set = new Set<string>();
	for (const item of items) {
		const raw = item.data?.season_event;
		if (!Array.isArray(raw)) continue;
		for (const v of raw) {
			if (typeof v === "string" && v.length > 0) set.add(v);
		}
	}
	return [...set].sort((a, b) => a.localeCompare(b));
}

/** Build the enriched event list. Items without any matching tag values
 *  still ship (the UI needs them for the dashboard listing) but with an
 *  empty `tagValues` array — the link helper uses that as the signal to
 *  keep the card non-interactive. */
export function buildEvents(items: ImportedItem[]): EventEntry[] {
	const rawEvents = readEventRows();
	const allTagValues = collectSeasonEventValues(items);

	return rawEvents.map((event) => {
		const prefix = `${event.name.toLowerCase()} (`;
		const exact = event.name.toLowerCase();
		const tagValues = allTagValues.filter((tv) => {
			const lower = tv.toLowerCase();
			return lower === exact || lower.startsWith(prefix);
		});
		return { ...event, tagValues };
	});
}

/** Writes events-data.json. Called by build-data.ts during the main
 *  pipeline; also runnable standalone (see main below) though that path
 *  has to rebuild the full item catalog to compute tag coverage. */
export function writeEvents(items: ImportedItem[]): void {
	const events = buildEvents(items);
	writeFileSync(EVENTS_OUT, JSON.stringify(events, null, 2));
	const withTags = events.filter((e) => e.tagValues.length > 0).length;
	console.log(
		`[export-events] wrote ${events.length} events (${withTags} with matching item tags)`,
	);
}

// ── CLI ──

async function main(): Promise<void> {
	// Standalone mode: rebuild the full item catalog so tag coverage is
	// accurate. Imports are lazy so build-data.ts (which calls buildEvents
	// directly with its already-built items) doesn't pay the cost twice.
	const { buildAllCollectibles } = await import("./import-collectibles");
	const { buildAchievements } = await import("./import-achievements");
	const { buildAllMiscellaneous } = await import("./import-misc");
	const { buildAllNookipediaItems } = await import("./import-nookipedia");
	const { buildSpecialNpcs } = await import("./import-special-npcs");

	const items: ImportedItem[] = [
		...buildAllCollectibles(),
		...buildAchievements(),
		...buildAllMiscellaneous(),
		...buildAllNookipediaItems(),
		...buildSpecialNpcs(),
	];
	writeEvents(items);
}

// Only run as CLI when invoked directly (not when imported by build-data).
const invokedDirectly = process.argv[1]?.endsWith("export-events.ts");
if (invokedDirectly) {
	main();
}
