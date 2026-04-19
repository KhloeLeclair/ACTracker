/**
 * Locale-aware time-of-day formatters. All output respects the host's
 * `Intl` settings so users in 24-hour locales see "19:09" / "15:00"
 * while 12-hour locales see "7:09 PM" / "3 PM".
 *
 * These operate on bare (hour, minute) tuples rather than `Date`s because
 * the weather prediction logic deals in game-day hours 0..23, not real
 * timestamps — the underlying date is arbitrary and only used so
 * `toLocaleTimeString` has something to format.
 */

// Shared base date for formatting — only the time fields matter.
const BASE = new Date(2000, 0, 1);

/** Format an hour of the day without minutes. Examples:
 *  - en-US: `formatHour(14)` → "2 PM"
 *  - de-DE: `formatHour(14)` → "14" (locale may add trailing unit marker)
 *
 *  Because bare-hour formatting looks ambiguous in 24-hour locales ("14"),
 *  callers that need an unambiguous readout on 24h locales should prefer
 *  `formatTime` with minute=0 instead — it produces "14:00". */
export function formatHour(hour: number): string {
	const d = new Date(BASE);
	d.setHours(hour, 0, 0, 0);
	return d.toLocaleTimeString(undefined, { hour: "numeric" });
}

/** Format an (hour, minute) pair with both fields always shown. Examples:
 *  - en-US: `formatTime(19, 9)` → "7:09 PM"
 *  - de-DE: `formatTime(19, 9)` → "19:09" */
export function formatTime(hour: number, minute: number): string {
	const d = new Date(BASE);
	d.setHours(hour, minute, 0, 0);
	return d.toLocaleTimeString(undefined, {
		hour: "numeric",
		minute: "2-digit",
	});
}

/** Format an (hour, minute) pair as a duration-style clock — useful for
 *  "Rain 11:00–13:00" range labels where we want consistent width on
 *  both sides regardless of locale. */
export function formatRange(startHour: number, endHour: number): string {
	return `${formatTime(startHour, 0)}–${formatTime(endHour, 0)}`;
}
