import type { ItemCategory } from "@shared/types";
import {
	Award,
	Bug,
	Building2,
	CircleEllipsis,
	Fence,
	Fish,
	Footprints,
	Frame,
	GraduationCap,
	Hammer,
	Image,
	LayoutGrid,
	Lightbulb,
	type LucideIcon,
	MessageCircle,
	Music,
	Package,
	Package2,
	Palette,
	ScrollText,
	Shell,
	Shirt,
	Sofa,
	Sparkles,
	Sprout,
	Umbrella,
	UserCircle,
	Users,
	Watch,
} from "lucide-vue-next";

/** One node in the collection navigation tree.
 *
 *  Leaves carry a match criteria (`itemCategory` + optional `subcategory`)
 *  that tells the Collection page which items belong in scope. Internal
 *  nodes inherit their scope from the union of their descendants —
 *  users viewing a parent node see every item that would show up at any
 *  of its leaves. */
export interface CategoryNode {
	id: string;
	label: string;
	/** Lucide fallback icon. Used when `iconItem` is missing or its image
	 *  fails to load. */
	icon?: LucideIcon;
	/** Representative item whose CDN image is used as the node's tile
	 *  icon. Takes priority over `icon` when present. */
	iconItem?: { category: ItemCategory; image: string };
	/** For leaves: the items-table category this node pulls from. */
	itemCategory?: ItemCategory;
	/** For leaves: narrows by items' `data.subcategory` field. */
	subcategory?: string;
	children?: CategoryNode[];
	/** Some categories need a bespoke list renderer instead of the
	 *  standard item grid. Achievements (Nook Miles+) is the only one
	 *  so far — it has tiered progress that doesn't map to a regular
	 *  card. */
	customRenderer?: "achievement";
}

/** Top-level + nested structure. Alphabetical within every level so the
 *  tile grid always renders in a stable, predictable order. */
export const COLLECTION_TREE: CategoryNode = {
	id: "root",
	label: "Collection",
	children: [
		{
			id: "clothing",
			label: "Clothing",
			icon: Shirt,
			iconItem: { category: "clothing", image: "TopsTexTopTshirtsLLoose1" },
			children: [
				{
					id: "accessories",
					label: "Accessories",
					icon: Sparkles,
					iconItem: { category: "clothing", image: "AccessoryGlassCircle2" },
					itemCategory: "clothing",
					subcategory: "accessories",
				},
				{
					id: "bags",
					label: "Bags",
					icon: Package,
					iconItem: { category: "clothing", image: "ToolBagBasket2" },
					itemCategory: "clothing",
					subcategory: "bags",
				},
				{
					id: "bottoms",
					label: "Bottoms",
					icon: Shirt,
					iconItem: { category: "clothing", image: "BottomsTexPantsNormalCropped3" },
					itemCategory: "clothing",
					subcategory: "bottoms",
				},
				{
					id: "dress-up",
					label: "Dress-Up",
					icon: Shirt,
					iconItem: { category: "clothing", image: "TopsTexOnepieceAlineLJumperskirt0" },
					itemCategory: "clothing",
					subcategory: "dress-up",
				},
				{
					id: "headwear",
					label: "Headwear",
					icon: Shirt,
					iconItem: { category: "clothing", image: "CapHatBaseball1" },
					itemCategory: "clothing",
					subcategory: "headwear",
				},
				{
					id: "other",
					label: "Other",
					icon: Package,
					iconItem: { category: "clothing", image: "TopsTexMarinesuitNormalLNook0" },
					itemCategory: "clothing",
					subcategory: "other",
				},
				{
					id: "shoes",
					label: "Shoes",
					icon: Footprints,
					iconItem: { category: "clothing", image: "ShoesKneePirates0" },
					itemCategory: "clothing",
					subcategory: "shoes",
				},
				{
					id: "socks",
					label: "Socks",
					icon: Footprints,
					iconItem: { category: "clothing", image: "SocksTexFluffy2" },
					itemCategory: "clothing",
					subcategory: "socks",
				},
				{
					id: "tops",
					label: "Tops",
					icon: Shirt,
					iconItem: { category: "clothing", image: "TopsTexTopYshirtsLCardiganyshirt1" },
					itemCategory: "clothing",
					subcategory: "tops",
				},
				{
					id: "umbrellas",
					label: "Umbrellas",
					icon: Umbrella,
					iconItem: { category: "clothing", image: "UmbrellaGingham3" },
					itemCategory: "clothing",
					subcategory: "umbrellas",
				},
			],
		},
		{
			id: "furnishings",
			label: "Furnishings",
			icon: Sofa,
			iconItem: { category: "furniture", image: "FtrAntiqueTableL_Remake_0_0" },
			children: [
				{
					id: "flooring",
					label: "Flooring",
					icon: LayoutGrid,
					iconItem: { category: "flooring", image: "MenuIcon/Floor" },
					itemCategory: "flooring",
				},
				{
					id: "furniture",
					label: "Furniture",
					icon: Sofa,
					iconItem: { category: "furniture", image: "FtrAntiqueTableL_Remake_0_0" },
					children: [
						{
							id: "ceiling",
							label: "Ceiling",
							icon: Lightbulb,
							iconItem: { category: "furniture", image: "FtrMilkGlassCeiling_Remake_0_0" },
							itemCategory: "furniture",
							subcategory: "ceiling",
						},
						{
							id: "housewares",
							label: "Housewares",
							icon: Sofa,
							iconItem: { category: "furniture", image: "FtrAntiqueDresser_Remake_0_0" },
							itemCategory: "furniture",
							subcategory: "housewares",
						},
						{
							id: "miscellaneous",
							label: "Miscellaneous",
							icon: Package,
							iconItem: { category: "furniture", image: "FtrCardboard_Remake_0_0" },
							itemCategory: "furniture",
							subcategory: "miscellaneous",
						},
						{
							id: "photos",
							label: "Photos",
							icon: Image,
							iconItem: { category: "photo", image: "BromideNpcSpMol_Remake_0_0" },
							itemCategory: "photo",
						},
						{
							id: "posters",
							label: "Posters",
							icon: Image,
							iconItem: { category: "poster", image: "PosterNpcSpTkkA" },
							itemCategory: "poster",
						},
						{
							id: "wall-mounted",
							label: "Wall-mounted",
							icon: Frame,
							iconItem: { category: "furniture", image: "FtrMuseumArtWall" },
							itemCategory: "furniture",
							subcategory: "wall-mounted",
						},
					],
				},
				{
					id: "rugs",
					label: "Rugs",
					icon: LayoutGrid,
					iconItem: { category: "rug", image: "RugSquarePatternL00" },
					itemCategory: "rug",
				},
				{
					id: "wallpaper",
					label: "Wallpaper",
					icon: LayoutGrid,
					iconItem: { category: "wallpaper", image: "MenuIcon/Wall" },
					itemCategory: "wallpaper",
				},
			],
		},
		{
			id: "island-life",
			label: "Island Life",
			icon: Users,
			iconItem: { category: "special_npc", image: "rco" },
			children: [
				{
					id: "reactions",
					label: "Reactions",
					icon: MessageCircle,
					iconItem: { category: "reaction", image: "AddPoseCool" },
					itemCategory: "reaction",
				},
				{
					id: "villagers",
					label: "Villagers",
					icon: Users,
					iconItem: { category: "villager", image: "wol12" },
					itemCategory: "villager",
				},
				{
					id: "special-npcs",
					label: "Special NPCs",
					icon: UserCircle,
					iconItem: { category: "special_npc", image: "sza" },
					itemCategory: "special_npc",
				},
			],
		},
		{
			id: "misc",
			label: "Miscellaneous",
			icon: Watch,
			iconItem: { category: "tool", image: "ToolStickTree" },
			children: [
				{
					id: "fencing",
					label: "Fencing",
					icon: Fence,
					iconItem: { category: "fence", image: "ItemFenceVerticalWood_Remake_0_0" },
					itemCategory: "fence",
				},
				{
					id: "gyroids",
					label: "Gyroids",
					icon: CircleEllipsis,
					iconItem: { category: "gyroid", image: "FtrHaniwaCrash00_Remake_0_0" },
					itemCategory: "gyroid",
				},
				{
					id: "interior-structures",
					label: "Interior Structures",
					icon: Building2,
					iconItem: { category: "interior_structure", image: "FtrWallHigh" },
					itemCategory: "interior_structure",
				},
				{
					id: "materials",
					label: "Materials",
					icon: Package2,
					iconItem: { category: "material", image: "FtrIcon/DIYWoodNormal" },
					itemCategory: "material",
				},
				{
					id: "plants",
					label: "Plants",
					icon: Sprout,
					iconItem: { category: "plant", image: "FtrIcon/SeedBushCamelliaPink" },
					itemCategory: "plant",
				},
				{
					id: "recipes",
					label: "Recipes",
					icon: ScrollText,
					iconItem: { category: "recipe", image: "FtrIcon/DIYRecipe" },
					itemCategory: "recipe",
				},
				{
					id: "songs",
					label: "Songs",
					icon: Music,
					iconItem: { category: "song", image: "mjk_Irish" },
					itemCategory: "song",
				},
				{
					id: "tools",
					label: "Tools",
					icon: Hammer,
					iconItem: { category: "tool", image: "ToolAxe" },
					itemCategory: "tool",
				},
			],
		},
		{
			id: "museum",
			label: "Museum",
			icon: GraduationCap,
			iconItem: { category: "special_npc", image: "owl" },
			children: [
				{
					id: "art",
					label: "Art",
					icon: Palette,
					iconItem: { category: "art", image: "FtrArtBarFB" },
					itemCategory: "art",
				},
				{
					id: "bugs",
					label: "Bugs",
					icon: Bug,
					iconItem: { category: "bug", image: "Ins23" },
					itemCategory: "bug",
				},
				{
					id: "fish",
					label: "Fish",
					icon: Fish,
					iconItem: { category: "fish", image: "Fish3" },
					itemCategory: "fish",
				},
				{
					id: "fossils",
					label: "Fossils",
					icon: GraduationCap,
					iconItem: { category: "fossil", image: "FtrFossilIchnology" },
					itemCategory: "fossil",
				},
				{
					id: "sea-creatures",
					label: "Sea Creatures",
					icon: Shell,
					iconItem: { category: "sea_creature", image: "Hotate" },
					itemCategory: "sea_creature",
				},
			],
		},
		{
			id: "nook-miles",
			label: "Nook Miles",
			icon: Award,
			iconItem: { category: "material", image: "FtrIcon/MilePlaneTicket" },
			itemCategory: "achievement",
			customRenderer: "achievement",
		},
	],
};

// ── Helpers ─────────────────────────────────────────────────────────────

/** Parent lookup built at module load so pathForNode and breadcrumbForNode
 *  are O(depth) without re-walking the tree on every call. */
const PARENT_MAP = new Map<CategoryNode, CategoryNode | null>();
function buildParentMap(node: CategoryNode, parent: CategoryNode | null) {
	PARENT_MAP.set(node, parent);
	for (const child of node.children ?? []) buildParentMap(child, node);
}
buildParentMap(COLLECTION_TREE, null);

/** Resolve a URL path (array of slugs) to its node. Unknown segments
 *  return the deepest node we could match — gives graceful degradation
 *  when a deprecated slug is in the URL. */
export function findNodeByPath(segments: string[]): CategoryNode {
	let node: CategoryNode = COLLECTION_TREE;
	for (const seg of segments) {
		if (!seg) continue;
		const next = node.children?.find((c) => c.id === seg);
		if (!next) return node;
		node = next;
	}
	return node;
}

/** Walk the tree for a node with a matching `itemCategory`. Used by the
 *  URL resolver to accept legacy flat `/collection/villager`-style
 *  links as pointers to their new tree location (Island Life ->
 *  Villagers). Returns null when no leaf carries that itemCategory. */
export function findNodeByItemCategory(category: string): CategoryNode | null {
	let found: CategoryNode | null = null;
	function walk(n: CategoryNode) {
		if (found) return;
		if (n.itemCategory === category) {
			found = n;
			return;
		}
		for (const child of n.children ?? []) walk(child);
	}
	walk(COLLECTION_TREE);
	return found;
}

/** URL-first resolver: tries the new hierarchical format first, then
 *  falls back to the legacy flat category name if the first segment
 *  matches a known itemCategory. Empty path returns the root. */
export function resolveUrlPath(segments: string[]): CategoryNode {
	const direct = findNodeByPath(segments);
	// If the walk succeeded past root we're good; return.
	if (direct !== COLLECTION_TREE) return direct;
	// Walk returned root — either segments were empty (correct) or the
	// first segment was unknown. Try the legacy-category fallback.
	const first = segments.find((s) => s);
	if (!first) return COLLECTION_TREE;
	return findNodeByItemCategory(first) ?? COLLECTION_TREE;
}

/** Slug path for a node, suitable for building a URL. Returns an empty
 *  array for the root so callers can join with "/". */
export function pathForNode(node: CategoryNode): string[] {
	const path: string[] = [];
	let n: CategoryNode | null | undefined = node;
	while (n && n !== COLLECTION_TREE) {
		path.unshift(n.id);
		n = PARENT_MAP.get(n);
	}
	return path;
}

/** Breadcrumb chain from root down to `node`, inclusive of both. */
export function breadcrumbForNode(node: CategoryNode): CategoryNode[] {
	const crumbs: CategoryNode[] = [];
	let n: CategoryNode | null | undefined = node;
	while (n) {
		crumbs.unshift(n);
		n = PARENT_MAP.get(n);
	}
	return crumbs;
}

export interface ItemSource {
	category: ItemCategory;
	subcategory?: string;
}

/** Flatten a node's scope into the set of (category, subcategory?) pairs
 *  that should be fetched and rendered. Parent nodes expand to include
 *  every descendant's leaves, so viewing Museum pulls in all five of
 *  art/bug/fish/fossil/sea_creature. */
export function collectSources(node: CategoryNode): ItemSource[] {
	const out: ItemSource[] = [];
	function walk(n: CategoryNode) {
		if (n.itemCategory) {
			out.push({ category: n.itemCategory, subcategory: n.subcategory });
		}
		for (const child of n.children ?? []) walk(child);
	}
	walk(node);
	return out;
}

/** Unique set of item categories to fetch for a node — dedup's the
 *  `collectSources` output on the category field. Useful when warming
 *  the items store. */
export function categoriesForNode(node: CategoryNode): ItemCategory[] {
	const set = new Set<ItemCategory>();
	for (const src of collectSources(node)) set.add(src.category);
	return [...set];
}

/** True when the node produces its items from a single source with no
 *  children. Leaves get slightly different UI treatment — they don't
 *  render a child tile grid, and their status filter reflects their
 *  one category. */
export function isLeaf(node: CategoryNode): boolean {
	return !node.children || node.children.length === 0;
}

/** A top-level group view suitable for the mega-menu, village progress
 *  sections, and any other place that wants to render "all categories
 *  grouped the ACTracker way". Each group is one top-level tree node;
 *  each card is one of its immediate children, flattened to the item
 *  categories it covers so existing per-category progress helpers
 *  still work. Leaf-only top-levels (e.g. Nook Miles) return a single
 *  synthetic card that points at themselves. */
export interface CollectionGroupView {
	node: CategoryNode;
	children: Array<{
		node: CategoryNode;
		/** Dedup'd set of item categories this child scope covers.
		 *  Passed to `collectionStore.collectedCount` et al. so the
		 *  cards still aggregate progress from the existing per-
		 *  category helpers. */
		itemCategories: ItemCategory[];
	}>;
}

export function getCollectionGroups(): CollectionGroupView[] {
	const groups: CollectionGroupView[] = [];
	for (const top of COLLECTION_TREE.children ?? []) {
		const children: CollectionGroupView["children"] = [];
		for (const child of top.children ?? []) {
			children.push({ node: child, itemCategories: categoriesForNode(child) });
		}
		// Leaf top-level (e.g. Nook Miles) — fall back to rendering itself
		// as a single card so the group isn't empty in the UI.
		if (children.length === 0 && top.itemCategory) {
			children.push({ node: top, itemCategories: [top.itemCategory] });
		}
		groups.push({ node: top, children });
	}
	return groups;
}

/** Test whether a given item belongs to a node's scope. Used by the
 *  Collection page to filter loaded items down to only what's in the
 *  current node — so viewing Furnishings > Furniture > Housewares only
 *  shows items where `category === 'furniture'` AND
 *  `data.subcategory === 'housewares'`. */
export function itemMatchesNode(
	item: { category: string; data: Record<string, unknown> | null },
	node: CategoryNode,
): boolean {
	const sources = collectSources(node);
	for (const src of sources) {
		if (item.category !== src.category) continue;
		if (src.subcategory) {
			const itemSub = (item.data as Record<string, unknown> | null)?.subcategory;
			if (itemSub !== src.subcategory) continue;
		}
		return true;
	}
	return false;
}
