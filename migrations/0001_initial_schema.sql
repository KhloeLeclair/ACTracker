-- ACTracker initial schema
-- Better Auth tables + reference data + user tracking tables

-- ── Better Auth core tables ──

CREATE TABLE IF NOT EXISTS "user" (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  email_verified INTEGER NOT NULL DEFAULT 0,
  image TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS "session" (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id),
  token TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS "account" (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id),
  account_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  access_token TEXT,
  refresh_token TEXT,
  id_token TEXT,
  access_token_expires_at INTEGER,
  refresh_token_expires_at INTEGER,
  scope TEXT,
  password TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS "verification" (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- ── Application tables ──

-- All game items (villagers, bugs, fish, fossils, art, recipes, catalog, etc.)
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  image_url TEXT,
  data TEXT  -- JSON blob for category-specific attributes
);

CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
CREATE INDEX IF NOT EXISTS idx_items_category_name ON items(category, name);

-- User profiles (extends Better Auth user table)
CREATE TABLE IF NOT EXISTS user_profiles (
  id TEXT PRIMARY KEY,
  display_name TEXT,
  avatar_url TEXT,
  share_slug TEXT,
  privacy INTEGER NOT NULL DEFAULT 0,  -- 0=public, 1=friends, 2=private
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_profiles_share_slug ON user_profiles(share_slug);

-- Villages / Islands
CREATE TABLE IF NOT EXISTS villages (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  hemisphere TEXT NOT NULL,
  native_fruit TEXT,
  weather_seed INTEGER,
  flag_pattern TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_villages_user_id ON villages(user_id);

-- Friendships
CREATE TABLE IF NOT EXISTS friendships (
  id TEXT PRIMARY KEY,
  requester_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_friendships_pair ON friendships(requester_id, recipient_id);
CREATE INDEX IF NOT EXISTS idx_friendships_recipient ON friendships(recipient_id);

-- Daily checklists
CREATE TABLE IF NOT EXISTS checklists (
  id TEXT PRIMARY KEY,
  village_id TEXT NOT NULL,
  label TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'daily',
  task_type TEXT NOT NULL DEFAULT 'custom',
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_checklists_village ON checklists(village_id);

CREATE TABLE IF NOT EXISTS checklist_completions (
  id TEXT PRIMARY KEY,
  checklist_id TEXT NOT NULL,
  sub_item_id TEXT,
  completed_date TEXT NOT NULL,
  completed_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_completions_checklist_date ON checklist_completions(checklist_id, completed_date);

-- Collection entries (core tracking)
CREATE TABLE IF NOT EXISTS collection_entries (
  id TEXT PRIMARY KEY,
  village_id TEXT NOT NULL,
  category TEXT NOT NULL,
  item_id TEXT NOT NULL,
  status TEXT,
  wishlisted INTEGER NOT NULL DEFAULT 0,
  tier INTEGER,  -- achievement tier progress (indexed for fast queries)
  metadata TEXT,  -- JSON for extras (completedTiers for non-sequential, spare count, etc.)
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_collection_village_cat_item ON collection_entries(village_id, category, item_id);
CREATE INDEX IF NOT EXISTS idx_collection_village_category ON collection_entries(village_id, category);
CREATE INDEX IF NOT EXISTS idx_collection_village_status ON collection_entries(village_id, category, status);
