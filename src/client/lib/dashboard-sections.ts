/**
 * Dashboard section catalog.
 *
 * Every configurable section on the dashboard has an entry here. The dashboard
 * page reads this to build its ordered section list, and the edit mode reads
 * it to know what to offer for reordering/hiding.
 *
 * Min-widths are given in rem and flow into a CSS custom property used by the
 * flex-wrap layout on the dashboard — sections declare their minimum and the
 * layout packs them into however many columns fit the viewport.
 *
 * Sections NOT listed here render outside the configurable zone (e.g. the
 * "Available in {month}" grid, which has its own full-width layout).
 */

export interface DashboardSectionDef {
	id: string;
	label: string;
	/** Flex-basis in rem. At this width the section takes its "ideal" size; the
	 *  layout is free to stretch it wider to fill a row. */
	minWidth: number;
}

export const DASHBOARD_SECTIONS: DashboardSectionDef[] = [
	{ id: "daily-tasks", label: "Daily Tasks", minWidth: 32 },
	{ id: "turnips", label: "Turnips", minWidth: 24 },
	{ id: "weather", label: "Weather", minWidth: 32 },
	{ id: "birthdays", label: "Birthdays", minWidth: 24 },
	{ id: "events", label: "Events & Seasons", minWidth: 24 },
];

export const DASHBOARD_SECTION_IDS = DASHBOARD_SECTIONS.map((s) => s.id);

export function getSectionDef(id: string): DashboardSectionDef | undefined {
	return DASHBOARD_SECTIONS.find((s) => s.id === id);
}

/**
 * Merge a user's saved layout with the default catalog. Ensures every section
 * in the catalog appears in the result (appended at the end if missing) and
 * drops any saved ids that don't correspond to a known section.
 */
export function resolveLayout(
	saved: {
		items: Array<{ id: string; hidden?: boolean; fullWidth?: boolean }>;
	} | null,
): Array<{ id: string; hidden: boolean; fullWidth: boolean }> {
	const known = new Set(DASHBOARD_SECTION_IDS);
	const seen = new Set<string>();
	const out: Array<{ id: string; hidden: boolean; fullWidth: boolean }> = [];

	if (saved) {
		for (const item of saved.items) {
			if (!known.has(item.id) || seen.has(item.id)) continue;
			out.push({
				id: item.id,
				hidden: item.hidden === true,
				fullWidth: item.fullWidth === true,
			});
			seen.add(item.id);
		}
	}
	for (const id of DASHBOARD_SECTION_IDS) {
		if (seen.has(id)) continue;
		out.push({ id, hidden: false, fullWidth: false });
	}
	return out;
}
