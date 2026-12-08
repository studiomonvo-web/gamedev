-- Remote Work Sim — skema D1.
-- Jalankan: npx wrangler d1 execute remote-work-sim --file=schema.sql --remote

CREATE TABLE IF NOT EXISTS sessions (
  id          TEXT PRIMARY KEY,
  role        TEXT NOT NULL,
  lang        TEXT NOT NULL DEFAULT 'en',
  data        TEXT NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_updated ON sessions(updated_at DESC);

CREATE TABLE IF NOT EXISTS events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id  TEXT NOT NULL,
  day         INTEGER NOT NULL DEFAULT 1,
  kind        TEXT NOT NULL,
  payload     TEXT,
  at          INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_events_kind ON events(kind);
