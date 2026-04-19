import type {
	CollectionEntry,
	CollectionStatus,
	DashboardLayout,
	GameItem,
	Hemisphere,
	ItemCategory,
	NativeFruit,
	UserProfile,
	Village,
} from "@shared/types";

const BASE = "/api";

// In-flight GET dedupe. Two callers hitting the same endpoint in the same tick
// share a single network round-trip. Only GETs are deduped — mutations must
// always run. Entries clear as soon as the promise settles.
const inflight = new Map<string, Promise<any>>();

async function request<T>(path: string, options?: RequestInit): Promise<T> {
	const method = (options?.method ?? "GET").toUpperCase();
	// Skip dedupe for aborted GETs — two callers with different AbortSignals
	// can't safely share a single underlying request.
	const dedupeKey = method === "GET" && !options?.signal ? `GET ${path}` : null;

	if (dedupeKey) {
		const existing = inflight.get(dedupeKey);
		if (existing) return existing as Promise<T>;
	}

	const run = (async () => {
		const res = await fetch(`${BASE}${path}`, {
			credentials: "include",
			headers: { "Content-Type": "application/json", ...options?.headers },
			...options,
		});
		if (!res.ok) {
			const body = await res.json().catch(() => ({}));
			throw new ApiError(res.status, body.error || res.statusText);
		}
		return res.json();
	})();

	if (dedupeKey) {
		inflight.set(dedupeKey, run);
		run.finally(() => {
			if (inflight.get(dedupeKey) === run) inflight.delete(dedupeKey);
		});
	}

	return run;
}

export class ApiError extends Error {
	constructor(
		public status: number,
		message: string,
	) {
		super(message);
	}
}

// ── Villages ──

export const villages = {
	list: () => request<Village[]>("/villages"),

	create: (data: {
		name: string;
		hemisphere: Hemisphere;
		nativeFruit?: NativeFruit;
		weatherSeed?: number;
		flagPattern?: string;
		excludedCategories?: ItemCategory[] | null;
	}) =>
		request<Village>("/villages", {
			method: "POST",
			body: JSON.stringify(data),
		}),

	update: (
		id: string,
		data: Partial<
			Pick<Village, "name" | "hemisphere" | "nativeFruit" | "weatherSeed" | "flagPattern" | "excludedCategories">
		>,
	) =>
		request<Village>(`/villages/${id}`, {
			method: "PATCH",
			body: JSON.stringify(data),
		}),

	delete: (id: string) => request<{ ok: boolean }>(`/villages/${id}`, { method: "DELETE" }),
};

// ── Collections ──

export const collections = {
	list: (villageId: string, category?: ItemCategory) => {
		const params = category ? `?category=${category}` : "";
		return request<CollectionEntry[]>(`/collections/${villageId}${params}`);
	},

	/** Batch fetch for multiple villages. Always scoped to the caller's own
	 *  villages; response is keyed by villageId. Villages not owned by the
	 *  caller are silently omitted. */
	listBatch: (villageIds: string[]) => {
		if (villageIds.length === 0)
			return Promise.resolve({} as Record<string, CollectionEntry[]>);
		return request<Record<string, CollectionEntry[]>>(
			`/collections?villageIds=${villageIds.join(",")}`,
		);
	},

	set: (
		villageId: string,
		data: {
			category: ItemCategory;
			itemId: string;
			status: CollectionStatus;
			wishlisted?: boolean;
			metadata?: Record<string, unknown>;
		},
	) =>
		request<CollectionEntry>(`/collections/${villageId}`, {
			method: "PUT",
			body: JSON.stringify(data),
		}),

	bulkSet: (
		villageId: string,
		entries: Array<{
			category: ItemCategory;
			itemId: string;
			status: CollectionStatus;
			metadata?: Record<string, unknown>;
		}>,
	) =>
		request<{ updated: number }>(`/collections/${villageId}/bulk`, {
			method: "PUT",
			body: JSON.stringify({ entries }),
		}),

	/** Get village info (public — works for any village) */
	villageInfo: (villageId: string) => request<Village>(`/collections/${villageId}/info`),

	/** Get a single item's status across all user's villages and friends' villages */
	itemStatus: (category: ItemCategory, itemId: string) =>
		request<{
			myVillages: Array<{
				villageId: string;
				villageName: string;
				status: string | null;
				wishlisted: boolean;
				tier: number | null;
				metadata: any;
			}>;
			friendVillages: Array<{
				friendId: string;
				friendName: string;
				friendImage: string | null;
				villageId: string;
				villageName: string;
				status: string | null;
				wishlisted: boolean;
			}>;
		}>(`/collections/item-status?category=${category}&itemId=${encodeURIComponent(itemId)}`),

	remove: (villageId: string, category: ItemCategory, itemId: string) =>
		request<{ ok: boolean }>(`/collections/${villageId}/${category}/${itemId}`, {
			method: "DELETE",
		}),
};

// ── Turnips ──

export interface TurnipWeek {
	id: string;
	villageId: string;
	weekStart: string; // YYYY-MM-DD (Sunday)
	buyPrice: number | null;
	sellPrices: (number | null)[] | null; // length 12, Mon AM..Sat PM
	pattern: 0 | 1 | 2 | 3 | null;
	previousPattern: 0 | 1 | 2 | 3 | null;
	source: "save" | "manual";
	createdAt: number;
	updatedAt: number;
}

export interface TurnipUpsert {
	weekStart: string;
	buyPrice?: number | null;
	sellPrices?: (number | null)[] | null;
	pattern?: 0 | 1 | 2 | 3 | null;
	previousPattern?: 0 | 1 | 2 | 3 | null;
	source?: "save" | "manual";
}

export const turnips = {
	list: (villageId: string, opts?: { from?: string; to?: string }) => {
		const params = new URLSearchParams();
		if (opts?.from) params.set("from", opts.from);
		if (opts?.to) params.set("to", opts.to);
		const qs = params.toString();
		return request<TurnipWeek[]>(`/turnips/${villageId}${qs ? `?${qs}` : ""}`);
	},

	get: (villageId: string, weekStart: string) =>
		request<TurnipWeek>(`/turnips/${villageId}/${weekStart}`),

	/** Batch fetch a single week's row for multiple villages. Response is
	 *  keyed by villageId; villages with no row that week resolve to null.
	 *  `weekStart` MUST be passed by the client — the worker runs in UTC and
	 *  can't otherwise agree with the rest of the system on what "this week"
	 *  means around the Sun↔Sat boundary. */
	currentWeekBatch: (villageIds: string[], weekStart: string) => {
		if (villageIds.length === 0) {
			return Promise.resolve({} as Record<string, TurnipWeek | null>);
		}
		const params = new URLSearchParams({
			villageIds: villageIds.join(","),
			weekStart,
		});
		return request<Record<string, TurnipWeek | null>>(`/turnips/current-week?${params}`);
	},

	upsert: (villageId: string, data: TurnipUpsert) =>
		request<TurnipWeek>(`/turnips/${villageId}`, {
			method: "PUT",
			body: JSON.stringify(data),
		}),

	remove: (villageId: string, weekStart: string) =>
		request<{ ok: boolean }>(`/turnips/${villageId}/${weekStart}`, {
			method: "DELETE",
		}),
};

// ── Items ──

export interface ItemsResponse {
	items: GameItem[];
	total: number;
	limit: number;
	offset: number;
}

export interface CategorySummary {
	category: ItemCategory;
	count: number;
}

export const items = {
	list: (category: ItemCategory, opts?: { search?: string; limit?: number; offset?: number }) => {
		const params = new URLSearchParams({ category });
		if (opts?.search) params.set("search", opts.search);
		if (opts?.limit) params.set("limit", String(opts.limit));
		if (opts?.offset) params.set("offset", String(opts.offset));
		return request<ItemsResponse>(`/items?${params}`);
	},

	get: (id: string) => request<GameItem>(`/items/${id}`),

	categorySummary: () => request<CategorySummary[]>("/items/categories/summary"),

	byIds: (ids: string[]) => request<GameItem[]>(`/items/by-ids?ids=${ids.join(",")}`),

	available: (hemisphere: "north" | "south", month: number) =>
		request<{
			items: GameItem[];
			leavingSoon: string[];
			newlyAvailable: string[];
		}>(`/items/available?hemisphere=${hemisphere}&month=${month}`),
};

// ── Friends ──

export interface FriendInfo {
	friendship: {
		id: string;
		requesterId: string;
		recipientId: string;
		status: string;
	};
	user:
		| {
				id: string;
				name: string;
				image: string | null;
				shareSlug: string | null;
		  }
		| undefined;
}

export interface FriendsResponse {
	friends: FriendInfo[];
	pending: (FriendInfo & { direction: "incoming" | "outgoing" })[];
}

export interface CompareResponse {
	iHaveTheyDont: string[];
	theyHaveIDont: string[];
	bothHave: string[];
}

export const friends = {
	list: () => request<FriendsResponse>("/friends"),

	request: (slug: string) =>
		request<{ id: string }>("/friends/request", {
			method: "POST",
			body: JSON.stringify({ slug }),
		}),

	accept: (friendshipId: string) =>
		request<{ id: string }>(`/friends/accept/${friendshipId}`, {
			method: "POST",
		}),

	remove: (friendshipId: string) =>
		request<{ ok: boolean }>(`/friends/${friendshipId}`, { method: "DELETE" }),

	villages: (friendUserId: string) => request<Village[]>(`/friends/villages/${friendUserId}`),

	compare: (
		friendUserId: string,
		category: ItemCategory,
		opts?: {
			villageId?: string;
			friendVillageId?: string;
		},
	) => {
		const params = new URLSearchParams({ category });
		if (opts?.villageId) params.set("villageId", opts.villageId);
		if (opts?.friendVillageId) params.set("friendVillageId", opts.friendVillageId);
		return request<CompareResponse>(`/friends/compare/${friendUserId}?${params}`);
	},
};

// ── Share ──

export interface SharedProfile {
	profile: { displayName: string; avatarUrl: string | null; shareSlug: string };
	villages: Village[];
	progress: Array<{ villageId: string; category: ItemCategory; count: number }>;
}

// ── Checklists ──

export interface ChecklistItem {
	id: string;
	villageId: string;
	label: string;
	/** 'daily' | 'weekly' | 'ongoing' */
	category: string;
	taskType: string;
	sortOrder: number;
	active: boolean;
	/** Optional item ID from the items table used as a custom icon */
	icon: string | null;
	/** Completion timestamp for 'ongoing' tasks (ms since epoch). Null = not done. */
	completedAt: number | null;
}

export interface ChecklistResponse {
	gameDate: string;
	checklists: ChecklistItem[];
	completions: number;
	completedKeys: string[];
}

export const checklistApi = {
	get: (villageId: string) => request<ChecklistResponse>(`/checklists/${villageId}`),

	/** Batch fetch for multiple villages. Response is keyed by villageId. */
	getBatch: (villageIds: string[]) => {
		if (villageIds.length === 0)
			return Promise.resolve({} as Record<string, ChecklistResponse>);
		return request<Record<string, ChecklistResponse>>(
			`/checklists?villageIds=${villageIds.join(",")}`,
		);
	},

	toggle: (villageId: string, checklistId: string, subItemId?: string) =>
		request<{ completed: boolean }>(`/checklists/${villageId}/toggle`, {
			method: "POST",
			body: JSON.stringify({ checklistId, subItemId }),
		}),

	add: (villageId: string, data: { label: string; category?: string; icon?: string | null }) =>
		request<ChecklistItem>(`/checklists/${villageId}`, {
			method: "POST",
			body: JSON.stringify(data),
		}),

	update: (
		villageId: string,
		checklistId: string,
		data: {
			label?: string;
			sortOrder?: number;
			active?: boolean;
			category?: string;
			icon?: string | null;
		},
	) =>
		request<ChecklistItem>(`/checklists/${villageId}/${checklistId}`, {
			method: "PATCH",
			body: JSON.stringify(data),
		}),

	/** Position-based reorder. Server renumbers the affected category's
	 *  sortOrders and returns the fully-refreshed ChecklistResponse for the
	 *  village. Use this for any drag-to-reorder or cross-category move. */
	reorder: (
		villageId: string,
		checklistId: string,
		data: { category: "daily" | "weekly" | "ongoing"; active: boolean; index: number },
	) =>
		request<ChecklistResponse>(`/checklists/${villageId}/${checklistId}/position`, {
			method: "PUT",
			body: JSON.stringify(data),
		}),

	remove: (villageId: string, checklistId: string) =>
		request<{ ok: boolean }>(`/checklists/${villageId}/${checklistId}`, {
			method: "DELETE",
		}),
};

// ── Profile ──

export const profile = {
	get: () => request<UserProfile>("/profile"),

	update: (data: {
		displayName?: string;
		shareSlug?: string | null;
		privacy?: number;
		timezone?: string | null;
		dashboardLayout?: DashboardLayout | null;
	}) =>
		request<UserProfile>("/profile", {
			method: "PATCH",
			body: JSON.stringify(data),
		}),

	deleteAccount: () => request<{ ok: boolean }>("/profile", { method: "DELETE" }),
};

// ── Mappings ──

interface MappingEntry {
	id: string;
	name: string;
	category: string;
}

export interface SaveIdMappings {
	villagers: Record<string, MappingEntry>;
	museumItems: Record<string, MappingEntry>;
	catalogItems: Record<string, MappingEntry>;
	recipes: Record<string, MappingEntry>;
	reactions: Record<string, MappingEntry>;
	achievements: Record<string, MappingEntry>;
	songs: Record<string, MappingEntry>;
}

export const mappings = {
	saveIds: () => request<SaveIdMappings>("/mappings/save-ids"),
};

// ── Search ──

export interface SearchVillageHit {
	id: string;
	name: string;
	hemisphere: Hemisphere;
	flagPattern: string | null;
	ownerId: string;
	ownerName: string;
	ownerImage: string | null;
	owned: boolean;
}

export interface SearchFriendHit {
	id: string;
	name: string;
	image: string | null;
	shareSlug: string | null;
}

export interface SearchResponse {
	items?: GameItem[];
	villages?: SearchVillageHit[];
	friends?: SearchFriendHit[];
}

export interface SearchOptions {
	include?: Array<"items" | "villages" | "friends">;
	categories?: ItemCategory[];
	itemLimit?: number;
	villageLimit?: number;
	friendLimit?: number;
	signal?: AbortSignal;
}

export const search = {
	query: (q: string, opts?: SearchOptions) => {
		const params = new URLSearchParams({ q });
		if (opts?.include?.length) params.set("include", opts.include.join(","));
		if (opts?.categories?.length) params.set("categories", opts.categories.join(","));
		if (opts?.itemLimit) params.set("itemLimit", String(opts.itemLimit));
		if (opts?.villageLimit) params.set("villageLimit", String(opts.villageLimit));
		if (opts?.friendLimit) params.set("friendLimit", String(opts.friendLimit));
		return request<SearchResponse>(`/search?${params}`, {
			signal: opts?.signal,
		});
	},
};

// ── Share ──

export const share = {
	get: (slug: string) => request<SharedProfile>(`/share/${slug}`),

	setSlug: (slug: string) =>
		request<{ slug: string }>("/share/slug", {
			method: "PUT",
			body: JSON.stringify({ slug }),
		}),
};
