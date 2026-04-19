/** All trackable collection categories in AC:NH */
export type ItemCategory =
	| "villager"
	| "special_npc"
	| "bug"
	| "fish"
	| "sea_creature"
	| "fossil"
	| "art"
	| "song"
	| "recipe"
	| "gyroid"
	| "reaction"
	| "achievement"
	| "furniture"
	| "interior_structure"
	| "clothing"
	| "wallpaper"
	| "flooring"
	| "rug"
	| "tool"
	| "fence"
	| "photo"
	| "poster"
	| "plant"
	| "material";

/** Collection status — meaning varies by category (see CATEGORY_STATUSES) */
export type CollectionStatus =
	| "caught"
	| "donated"
	| "found"
	| "owned"
	| "cataloged"
	| "learned"
	| "grown"
	| "planted"
	| "met"
	| "current"
	| "past"
	| "in_progress"
	| "completed";

export type Hemisphere = "north" | "south";

export type NativeFruit = "apple" | "orange" | "pear" | "peach" | "cherry";

export type Season = "spring" | "summer" | "autumn" | "winter";

/** 0=public, 1=friends only, 2=private */
export enum ProfilePrivacy {
	Public = 0,
	Friends = 1,
	Private = 2,
}

/** Reference data item from the items table.
 *
 *  `image` stores the path-only portion of a CDN URL (e.g. "MenuIcon/Ins10").
 *  Full URLs are constructed via `itemImageUrl()` from src/shared/item-image.ts
 *  so we can swap CDN hosts without touching the DB, and so items can expose
 *  additional image variants (furniture form of a critter, fake version of
 *  an art piece, closet icon for clothing, etc.) via `data.images`.
 *
 *  Tags are no longer stored on items — the `ItemSearchIndex` derives them
 *  from `data` via the declarative schema in `src/shared/tag-schema.ts`.
 *  Callers that need an item's tags should read them off the index rather
 *  than the item itself. */
export interface GameItem {
	id: string;
	category: ItemCategory;
	name: string;
	image: string | null;
	data: Record<string, unknown> | null;
}

/** A user's village/island */
export interface Village {
	id: string;
	userId: string;
	name: string;
	hemisphere: Hemisphere;
	nativeFruit: NativeFruit | null;
	weatherSeed: number | null;
	flagPattern: string | null;
	excludedCategories: ItemCategory[] | null;
	createdAt: number;
	updatedAt: number;
}

/** A collection entry — one item tracked for one village */
export interface CollectionEntry {
	id: string;
	villageId: string;
	category: ItemCategory;
	itemId: string;
	status: CollectionStatus | null;
	wishlisted: boolean;
	tier: number | null;
	metadata: Record<string, unknown> | null;
	createdAt: number;
	updatedAt: number;
}

/** User profile (extends auth user) */
export interface UserProfile {
	id: string;
	displayName: string | null;
	avatarUrl: string | null;
	shareSlug: string | null;
	privacy: number;
	timezone: string | null;
	dashboardLayout: DashboardLayout | null;
	createdAt: number;
	updatedAt: number;
}

export interface DashboardLayout {
	items: Array<{
		id: string;
		hidden?: boolean;
		/** Force this section to span the full dashboard width on wide layouts
		 *  instead of participating in the auto-columnized flex-wrap grid. */
		fullWidth?: boolean;
	}>;
}

/** Friendship between two users */
export interface Friendship {
	id: string;
	requesterId: string;
	recipientId: string;
	status: "pending" | "accepted";
	createdAt: number;
}

/** API response for collection progress summary */
export interface CollectionProgress {
	category: ItemCategory;
	total: number;
	collected: number;
}
