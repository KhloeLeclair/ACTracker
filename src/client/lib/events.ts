import eventsData from "./events-data.json";

export interface GameEvent {
	name: string;
	displayName: string;
	type: string;
	startDate: Date | null;
	endDate: Date | null;
	/** `season_event` tag values on items that belong to this event. Empty
	 *  when nothing in the catalog is tagged under this event (calendar
	 *  seasons, personal dates) — callers should treat empty as "don't
	 *  offer a collection filter link". */
	tagValues: string[];
}

/** Parse a date range string like "Feb 25 – May 31" or "Apr 1 – Apr 12" into Date objects */
function parseDateRange(str: string, year: number): { start: Date; end: Date } | null {
	if (!str) return null;

	// Handle formats like "Feb 25 – May 31" or "Apr 1"
	const parts = str.split(/\s*[–-]\s*/);
	const startStr = parts[0]?.trim();
	const endStr = parts[1]?.trim() ?? startStr;

	function parseDate(s: string, yr: number): Date | null {
		const d = new Date(`${s}, ${yr}`);
		return Number.isNaN(d.getTime()) ? null : d;
	}

	const start = parseDate(startStr, year);
	let end = parseDate(endStr, year);

	if (!start) return null;
	if (!end) end = start;

	// If end is before start, it wraps to next year
	if (end < start) {
		end = new Date(end);
		end.setFullYear(end.getFullYear() + 1);
	}

	// Set end to end of day
	end.setHours(23, 59, 59);

	return { start, end };
}

/** Get current and upcoming events for a hemisphere */
export function getActiveEvents(hemisphere: "north" | "south"): {
	current: GameEvent[];
	upcoming: GameEvent[];
} {
	const now = new Date();
	const year = now.getFullYear();
	const hemKey = hemisphere === "north" ? "nh" : "sh";

	const current: GameEvent[] = [];
	const upcoming: GameEvent[] = [];

	for (const event of eventsData) {
		// Try current year, then check surrounding years
		const yearStr = String(year);
		const dateStr = event.dates[yearStr]?.[hemKey];

		if (!dateStr) continue;

		const range = parseDateRange(dateStr, year);
		if (!range) continue;

		const gameEvent: GameEvent = {
			name: event.name,
			displayName: event.displayName,
			type: event.type,
			startDate: range.start,
			endDate: range.end,
			tagValues: Array.isArray((event as { tagValues?: unknown }).tagValues)
				? ((event as { tagValues: string[] }).tagValues)
				: [],
		};

		if (now >= range.start && now <= range.end) {
			current.push(gameEvent);
		} else if (range.start > now) {
			// Upcoming within 14 days
			const daysUntil = (range.start.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
			if (daysUntil <= 14) {
				upcoming.push(gameEvent);
			}
		}
	}

	// Deduplicate by display name — keep the first (more general) entry
	function dedup(events: GameEvent[]): GameEvent[] {
		const seen = new Set<string>();
		return events.filter((e) => {
			if (seen.has(e.displayName)) return false;
			seen.add(e.displayName);
			return true;
		});
	}

	// Sort upcoming by start date
	upcoming.sort((a, b) => (a.startDate?.getTime() ?? 0) - (b.startDate?.getTime() ?? 0));

	return { current: dedup(current), upcoming: dedup(upcoming) };
}

export function formatEventDate(date: Date): string {
	return date.toLocaleDateString("default", { month: "short", day: "numeric" });
}
