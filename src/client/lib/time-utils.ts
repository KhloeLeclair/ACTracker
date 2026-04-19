/** Structured time window for a critter's current-month availability.
 *  Hours are 0-23 in 24-hour form; `startHour === 0 && endHour === 24`
 *  represents "All day". Windows can wrap past midnight (e.g. 17→8 is
 *  "5 PM – 8 AM"). */
export interface TimeRange {
	startHour: number;
	endHour: number;
}

/** Does the range cover the given real-world hour? Handles both normal
 *  and wrapping ranges. */
export function isAvailableAtHour(range: TimeRange | null | undefined, hour: number): boolean {
	if (!range) return false;
	const { startHour, endHour } = range;
	if (startHour === endHour) return false;
	if (startHour <= endHour) return hour >= startHour && hour < endHour;
	return hour >= startHour || hour < endHour;
}

/** Convenience wrapper around isAvailableAtHour pinned to now. */
export function isAvailableNow(range: TimeRange | null | undefined): boolean {
	return isAvailableAtHour(range, new Date().getHours());
}

/** 24-element boolean array marking which hours a TimelineBar should
 *  highlight as active. */
export function getTimelineSlots(range: TimeRange | null | undefined): boolean[] {
	const slots = new Array(24).fill(false);
	for (let h = 0; h < 24; h++) slots[h] = isAvailableAtHour(range, h);
	return slots;
}

function formatHour(hour: number): string {
	if (hour === 0 || hour === 24) return "12 AM";
	if (hour === 12) return "12 PM";
	if (hour < 12) return `${hour} AM`;
	return `${hour - 12} PM`;
}

/** Render "8 AM – 5 PM" / "All day" from a structured range. Returns
 *  null for null/undefined so callers can `v-if` on the result. */
export function formatTimeRange(range: TimeRange | null | undefined): string | null {
	if (!range) return null;
	const { startHour, endHour } = range;
	if (startHour === 0 && endHour === 24) return "All day";
	return `${formatHour(startHour)} – ${formatHour(endHour)}`;
}
