-- Additions to support checklist edit mode:
--
-- 1. `icon` holds an optional image reference for custom tasks. Stored as
--    an item ID from the `items` table — the client resolves it via the
--    item store and builds a URL via `itemImageUrl()`. Built-in templates
--    continue to use the hardcoded TASK_ICONS map in DailyChecklist.vue
--    and ignore this column.
--
-- 2. `completed_at` holds the completion timestamp for ongoing tasks —
--    tasks that don't reset daily or weekly. Daily and weekly tasks still
--    use `checklist_completions` keyed on game date. When null, the task
--    is considered not-yet-completed.
--
-- The existing `category` column already supports any string, so adding
-- 'ongoing' as a third value ('daily' | 'weekly' | 'ongoing') needs no
-- schema change — just server-side validation updates.

ALTER TABLE checklists ADD COLUMN icon TEXT;
ALTER TABLE checklists ADD COLUMN completed_at INTEGER;
