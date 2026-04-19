import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// ── Better Auth core tables ──

export const user = sqliteTable("user", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	email: text("email").notNull().unique(),
	emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
	image: text("image"),
	createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
	updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const session = sqliteTable("session", {
	id: text("id").primaryKey(),
	userId: text("user_id").notNull(),
	token: text("token").notNull().unique(),
	expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
	ipAddress: text("ip_address"),
	userAgent: text("user_agent"),
	createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
	updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const account = sqliteTable("account", {
	id: text("id").primaryKey(),
	userId: text("user_id").notNull(),
	accountId: text("account_id").notNull(),
	providerId: text("provider_id").notNull(),
	accessToken: text("access_token"),
	refreshToken: text("refresh_token"),
	idToken: text("id_token"),
	accessTokenExpiresAt: integer("access_token_expires_at", {
		mode: "timestamp_ms",
	}),
	refreshTokenExpiresAt: integer("refresh_token_expires_at", {
		mode: "timestamp_ms",
	}),
	scope: text("scope"),
	password: text("password"),
	createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
	updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const verification = sqliteTable("verification", {
	id: text("id").primaryKey(),
	identifier: text("identifier").notNull(),
	value: text("value").notNull(),
	expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
	createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
	updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

// ── Application tables ──

/** Reference data — all game items in a single flat table */
export const items = sqliteTable(
	"items",
	{
		id: text("id").primaryKey(),
		category: text("category").notNull(),
		name: text("name").notNull(),
		// Stored as the path-only portion of a CDN URL, e.g. "MenuIcon/Ins10".
		// Build the full URL via itemImageUrl() in src/shared/item-image.ts.
		image: text("image"),
		data: text("data", { mode: "json" }),
	},
	(table) => [
		index("idx_items_category").on(table.category),
		index("idx_items_category_name").on(table.category, table.name),
	],
);

/** Denormalized lookup table for tag-style searches on items. See
 *  migrations/0010_item_tags.sql for the list of `kind` values in use. */
export const itemTags = sqliteTable(
	"item_tags",
	{
		itemId: text("item_id").notNull(),
		kind: text("kind").notNull(),
		value: text("value").notNull(),
	},
	(table) => [
		uniqueIndex("pk_item_tags").on(table.itemId, table.kind, table.value),
		index("idx_item_tags_kind_value").on(table.kind, table.value),
		index("idx_item_tags_item").on(table.itemId),
	],
);

/** User profiles — extends Better Auth's user table */
export const userProfiles = sqliteTable(
	"user_profiles",
	{
		id: text("id").primaryKey(),
		displayName: text("display_name"),
		avatarUrl: text("avatar_url"),
		shareSlug: text("share_slug"),
		privacy: integer("privacy").notNull().default(0), // 0=public, 1=friends, 2=private
		timezone: text("timezone"), // IANA tz — for 5AM local-time game date rollover
		/** Per-user dashboard section order and visibility. JSON: { items: [{id, hidden?}] }.
		 *  Sections not in this list fall back to the default catalog order at the end.
		 *  Null = user hasn't customized, render the default layout. */
		dashboardLayout: text("dashboard_layout", { mode: "json" }).$type<{
			items: Array<{ id: string; hidden?: boolean; fullWidth?: boolean }>;
		}>(),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.notNull()
			.$defaultFn(() => new Date()),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(table) => [uniqueIndex("idx_user_profiles_share_slug").on(table.shareSlug)],
);

/** Villages/Islands — a user can have multiple */
export const villages = sqliteTable(
	"villages",
	{
		id: text("id").primaryKey(),
		userId: text("user_id").notNull(),
		name: text("name").notNull(),
		hemisphere: text("hemisphere").notNull(),
		nativeFruit: text("native_fruit"),
		weatherSeed: integer("weather_seed"),
		flagPattern: text("flag_pattern"),
		excludedCategories: text("excluded_categories"),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.notNull()
			.$defaultFn(() => new Date()),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(table) => [index("idx_villages_user_id").on(table.userId)],
);

/** Friend relationships between users */
export const friendships = sqliteTable(
	"friendships",
	{
		id: text("id").primaryKey(),
		requesterId: text("requester_id").notNull(),
		recipientId: text("recipient_id").notNull(),
		status: text("status").notNull().default("pending"),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(table) => [
		uniqueIndex("idx_friendships_pair").on(table.requesterId, table.recipientId),
		index("idx_friendships_recipient").on(table.recipientId),
	],
);

/** Daily checklist tasks */
export const checklists = sqliteTable(
	"checklists",
	{
		id: text("id").primaryKey(),
		villageId: text("village_id").notNull(),
		label: text("label").notNull(),
		// 'daily' | 'weekly' | 'ongoing'. Ongoing tasks don't reset automatically;
		// their completion state lives on `completedAt` below rather than in the
		// checklist_completions table.
		category: text("category").notNull().default("daily"),
		taskType: text("task_type").notNull().default("custom"),
		sortOrder: integer("sort_order").notNull().default(0),
		active: integer("active", { mode: "boolean" }).notNull().default(true),
		/** Optional item ID from the `items` table used as a custom icon. Ignored
		 *  for built-in templates, which use the hardcoded TASK_ICONS map. */
		icon: text("icon"),
		/** Completion timestamp for 'ongoing' category tasks. Null = not done. */
		completedAt: integer("completed_at", { mode: "timestamp_ms" }),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(table) => [index("idx_checklists_village").on(table.villageId)],
);

/** Checklist completion records */
export const checklistCompletions = sqliteTable(
	"checklist_completions",
	{
		id: text("id").primaryKey(),
		checklistId: text("checklist_id").notNull(),
		subItemId: text("sub_item_id"),
		completedDate: text("completed_date").notNull(),
		completedAt: integer("completed_at", { mode: "timestamp_ms" })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(table) => [index("idx_completions_checklist_date").on(table.checklistId, table.completedDate)],
);

/** Turnip price tracking — one row per (village, week).
 *  Pattern values: 0=Fluctuating, 1=LargeSpike, 2=Decreasing, 3=SmallSpike,
 *  -1/null=Unknown. When sourced from a save, the pattern is exact; when
 *  entered manually, pattern stays null and prediction degrades to a range
 *  over all four patterns weighted by previousPattern (also nullable). */
export const turnipWeeks = sqliteTable(
	"turnip_weeks",
	{
		id: text("id").primaryKey(),
		villageId: text("village_id").notNull(),
		/** ISO date (YYYY-MM-DD) of the Sunday that starts this stalk-market week. */
		weekStart: text("week_start").notNull(),
		/** Daisy Mae's Sunday buy price, in bells. Null if unknown. */
		buyPrice: integer("buy_price"),
		/** JSON [number|null] length 12, indexed Mon AM..Sat PM. */
		sellPrices: text("sell_prices", { mode: "json" }).$type<(number | null)[]>(),
		pattern: integer("pattern"),
		previousPattern: integer("previous_pattern"),
		/** 'save' = ground truth from save file, 'manual' = user-entered. */
		source: text("source").notNull().default("manual"),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.notNull()
			.$defaultFn(() => new Date()),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(table) => [
		uniqueIndex("idx_turnip_weeks_village_week").on(table.villageId, table.weekStart),
		index("idx_turnip_weeks_village").on(table.villageId),
	],
);

/** Collection entries — the core tracking table */
export const collectionEntries = sqliteTable(
	"collection_entries",
	{
		id: text("id").primaryKey(),
		villageId: text("village_id").notNull(),
		category: text("category").notNull(),
		itemId: text("item_id").notNull(),
		status: text("status"),
		wishlisted: integer("wishlisted", { mode: "boolean" }).notNull().default(false),
		tier: integer("tier"),
		metadata: text("metadata", { mode: "json" }),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.notNull()
			.$defaultFn(() => new Date()),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(table) => [
		uniqueIndex("idx_collection_village_cat_item").on(
			table.villageId,
			table.category,
			table.itemId,
		),
		index("idx_collection_village_category").on(table.villageId, table.category),
	],
);
