-- Per-village category exclusion from completion tracking.
-- Stored as a JSON array of ItemCategory strings, e.g. '["fence","flower"]'.
-- NULL means "use defaults" so existing villages don't need backfilling.
ALTER TABLE villages ADD COLUMN excluded_categories TEXT;