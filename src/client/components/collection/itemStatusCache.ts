import type { ItemCategory } from "@shared/types";
import type { collections } from "@/lib/api";

// Session cache for itemStatus responses so reopening an ItemDetailModal for
// the same item doesn't re-hit the API. Entries are cleared via
// `invalidateItemStatus` after mutations that could have changed the result.

type ItemStatusResult = Awaited<ReturnType<typeof collections.itemStatus>>;

export const itemStatusCache = new Map<string, ItemStatusResult>();

export function itemStatusKey(category: ItemCategory, itemId: string): string {
	return `${category}:${itemId}`;
}

export function invalidateItemStatus(category: ItemCategory, itemId: string): void {
	itemStatusCache.delete(itemStatusKey(category, itemId));
}
