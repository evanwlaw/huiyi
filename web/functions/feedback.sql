-- The table for functions/api/feedback.ts. One row per different report a day;
-- `times` counts repeats, such as a retry whose first answer was lost.
CREATE TABLE IF NOT EXISTS reports (
  key TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  times INTEGER NOT NULL DEFAULT 1,
  kind TEXT NOT NULL,
  comment TEXT,
  page TEXT NOT NULL,
  word TEXT,
  pinyin TEXT,
  meaning TEXT,
  language TEXT NOT NULL,
  version TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS reports_by_day ON reports (day);
