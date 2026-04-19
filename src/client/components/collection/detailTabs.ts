import type { GameItem, ItemCategory } from "@shared/types";
import type { Component } from "vue";
import ArtComparisonTab from "./tabs/ArtComparisonTab.vue";
import ArtDetailsTab from "./tabs/ArtDetailsTab.vue";
import ClothingDetailsTab from "./tabs/ClothingDetailsTab.vue";
import CritterDetailsTab from "./tabs/CritterDetailsTab.vue";
import FenceDetailsTab from "./tabs/FenceDetailsTab.vue";
import FossilDetailsTab from "./tabs/FossilDetailsTab.vue";
import GenericDetailsTab from "./tabs/GenericDetailsTab.vue";
import GyroidDetailsTab from "./tabs/GyroidDetailsTab.vue";
import InteriorDetailsTab from "./tabs/InteriorDetailsTab.vue";
import ReactionDetailsTab from "./tabs/ReactionDetailsTab.vue";
import SongDetailsTab from "./tabs/SongDetailsTab.vue";
import SpecialNpcProfileTab from "./tabs/SpecialNpcProfileTab.vue";
import ToolDetailsTab from "./tabs/ToolDetailsTab.vue";
import VariationsTab from "./tabs/VariationsTab.vue";
import VillagerHouseTab from "./tabs/VillagerHouseTab.vue";
import VillagerParadiseTab from "./tabs/VillagerParadiseTab.vue";
import VillagerProfileTab from "./tabs/VillagerProfileTab.vue";

/** A tab component rendered inside ItemDetailModal. Every tab receives the
 *  current item as its single prop and owns its own layout. */
export interface DetailTabProps {
	item: GameItem;
}

/** Runtime data the modal passes to `shouldShow` predicates. `siblings` is
 *  the set of loaded items in the same category — used by the variations
 *  tab to decide whether a spread family has any peers to navigate to. */
export interface DetailTabContext {
	siblings: GameItem[];
}

export interface DetailTab {
	id: string;
	label: string;
	component: Component;
	/** Optional gate — return false to hide this tab for the current item.
	 *  Keeps the variations tab out of the UI when an item has no variants
	 *  to display. */
	shouldShow?: (item: GameItem, ctx: DetailTabContext) => boolean;
}

/** Items have variations in one of two shapes:
 *   - Dedup'd (customizable furniture, gyroids, tools, photos): a
 *     `data.variations[]` array on the single item.
 *   - Spread (clothing, non-customizable furniture): one item per variant,
 *     siblings sharing the same name + internalId within the category. */
function hasVariations(item: GameItem, ctx: DetailTabContext): boolean {
	const data = (item.data ?? {}) as Record<string, unknown>;
	const direct = data.variations;
	if (Array.isArray(direct) && direct.length > 1) return true;
	// Spread families share a name within the category (clothing variants
	// each get their own internalId, so name is the reliable key).
	let count = 0;
	for (const s of ctx.siblings) {
		if (s.name !== item.name) continue;
		count++;
		if (count > 1) return true;
	}
	return false;
}

const variationsTab: DetailTab = {
	id: "variations",
	label: "Variations",
	component: VariationsTab,
	shouldShow: hasVariations,
};

/** Per-category tab lists. Categories without an entry fall through to
 *  `DEFAULT_TABS` so they keep the generic rendering until a specialized
 *  component replaces it. */
export const DETAIL_TABS: Partial<Record<ItemCategory, DetailTab[]>> = {
	villager: [
		{ id: "profile", label: "Profile", component: VillagerProfileTab },
		{ id: "house", label: "House", component: VillagerHouseTab },
		{
			id: "paradise",
			label: "Paradise Planning",
			component: VillagerParadiseTab,
			shouldShow: (item) => {
				const data = (item.data ?? {}) as Record<string, unknown>;
				return data.paradise != null;
			},
		},
	],
	special_npc: [
		{ id: "profile", label: "Profile", component: SpecialNpcProfileTab },
	],
	bug: [{ id: "details", label: "Details", component: CritterDetailsTab }],
	fish: [{ id: "details", label: "Details", component: CritterDetailsTab }],
	sea_creature: [{ id: "details", label: "Details", component: CritterDetailsTab }],
	art: [
		{ id: "details", label: "Details", component: ArtDetailsTab },
		{ id: "comparison", label: "Comparison", component: ArtComparisonTab },
	],
	fence: [{ id: "details", label: "Details", component: FenceDetailsTab }],
	fossil: [{ id: "details", label: "Details", component: FossilDetailsTab }],
	song: [{ id: "details", label: "Details", component: SongDetailsTab }],
	gyroid: [
		{ id: "details", label: "Details", component: GyroidDetailsTab },
		variationsTab,
	],
	reaction: [{ id: "details", label: "Details", component: ReactionDetailsTab }],
	tool: [
		{ id: "details", label: "Details", component: ToolDetailsTab },
		variationsTab,
	],
	wallpaper: [{ id: "details", label: "Details", component: InteriorDetailsTab }],
	flooring: [{ id: "details", label: "Details", component: InteriorDetailsTab }],
	rug: [{ id: "details", label: "Details", component: InteriorDetailsTab }],
	furniture: [
		{ id: "details", label: "Details", component: GenericDetailsTab },
		variationsTab,
	],
	photo: [
		{ id: "details", label: "Details", component: GenericDetailsTab },
		variationsTab,
	],
	poster: [
		{ id: "details", label: "Details", component: GenericDetailsTab },
		variationsTab,
	],
	clothing: [
		{ id: "details", label: "Details", component: ClothingDetailsTab },
		variationsTab,
	],
};

export const DEFAULT_TABS: DetailTab[] = [
	{ id: "details", label: "Details", component: GenericDetailsTab },
];

export function tabsForCategory(category: ItemCategory | undefined): DetailTab[] {
	if (!category) return DEFAULT_TABS;
	return DETAIL_TABS[category] ?? DEFAULT_TABS;
}

export type { GameItem };
