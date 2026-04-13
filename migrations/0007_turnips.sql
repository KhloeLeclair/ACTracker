CREATE TABLE turnip_weeks (
  id TEXT PRIMARY KEY,
  village_id TEXT NOT NULL,
  week_start TEXT NOT NULL,
  buy_price INTEGER,
  sell_prices TEXT,
  pattern INTEGER,
  previous_pattern INTEGER,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX idx_turnip_weeks_village_week ON turnip_weeks(village_id, week_start);
CREATE INDEX idx_turnip_weeks_village ON turnip_weeks(village_id);
