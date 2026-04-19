-- Materialized lookup table for item tag searches.
--
-- The items table is reference data rebuilt wholesale on import, so we can
-- afford a denormalized tag table without worrying about write amplification.
-- This makes theme/style/color/series/link lookups fast and composable:
--
--   SELECT i.* FROM items i
--   WHERE i.category = 'furniture'
--     AND EXISTS (SELECT 1 FROM item_tags WHERE item_id=i.id AND kind='theme' AND value='Fancy');
--
-- Kinds in use (rebuilt on every import):
--   theme          — furniture/interior/wallpaper/flooring/rug themes[]
--   style          — clothing + villager styles[] (favorite styles for villagers)
--   color          — clothing (per-variation) + interior + villager + song + photo (per-variation)
--   label_theme    — clothing label_themes[]
--   function       — furniture functions[] (Chair, Table, Bed, etc.)
--   series         — furniture/interior/rug item_series (scalar)
--   set            — furniture/interior item_set (scalar)
--   fossil_group   — fossil pieces → their dinosaur group
--   villager_link  — photo/poster → the villager it depicts
--   crafted_item   — recipe → the internal ID of the item it crafts
--
-- No foreign key on item_id: the import script rebuilds both tables in
-- lockstep and we don't edit them at runtime.

CREATE TABLE IF NOT EXISTS item_tags (
	item_id TEXT NOT NULL,
	kind TEXT NOT NULL,
	value TEXT NOT NULL,
	PRIMARY KEY (item_id, kind, value)
);

CREATE INDEX IF NOT EXISTS idx_item_tags_kind_value ON item_tags (kind, value);
CREATE INDEX IF NOT EXISTS idx_item_tags_item ON item_tags (item_id);
