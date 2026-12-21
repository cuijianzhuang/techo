-- Idempotent: safe to run more than once.
CREATE TABLE IF NOT EXISTS entries (
  id         TEXT PRIMARY KEY,
  date       TEXT NOT NULL,              -- YYYY-MM-DD
  title      TEXT NOT NULL,
  latin      TEXT NOT NULL DEFAULT '',
  stamp      TEXT NOT NULL DEFAULT '',
  aside      TEXT NOT NULL DEFAULT '',
  body       TEXT NOT NULL DEFAULT '',
  note       TEXT NOT NULL DEFAULT '',
  mood       TEXT NOT NULL DEFAULT 'mug', -- mug | sleep | none
  quote      TEXT NOT NULL DEFAULT '',
  quote_src  TEXT NOT NULL DEFAULT '',
  photo_key  TEXT NOT NULL DEFAULT '',   -- R2 keys, comma separated (up to 3), e.g. p/<uuid>.jpg
  photo_cap  TEXT NOT NULL DEFAULT '',   -- their captions, one per line
  stickers   TEXT NOT NULL DEFAULT '',   -- comma list, e.g. rain,cat (see render.js)
  status     TEXT NOT NULL DEFAULT 'published', -- draft | published; the book shows published only
  place      TEXT NOT NULL DEFAULT '',   -- where it was written, e.g. 上海 · 徐汇
  geo        TEXT NOT NULL DEFAULT '',   -- "lat,lon", two decimals
  weather    TEXT NOT NULL DEFAULT '',   -- that day's weather, e.g. 多云 18~25°
  font       TEXT NOT NULL DEFAULT '',   -- this page's font (a font id, render.js FONTS); empty: the book's
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_entries_date ON entries(date, created_at);
-- loose lines written during the day; the nightly summary turns them into a draft page
CREATE TABLE IF NOT EXISTS jots (
  id         TEXT PRIMARY KEY,
  text       TEXT NOT NULL,
  created_at INTEGER NOT NULL,            -- ms since epoch
  used_in    TEXT NOT NULL DEFAULT ''     -- entry id once summarised
);
CREATE INDEX IF NOT EXISTS idx_jots_created ON jots(created_at);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT OR IGNORE INTO settings (key, value) VALUES ('email','hello@example.com'),('github',''),('githubText','');
-- passwords, by scope: 'book' (the whole book), 'd-YYYY-MM-DD' (every page of that day) or an entry id
-- (that page alone); only PBKDF2 hashes are kept
CREATE TABLE IF NOT EXISTS locks (scope TEXT PRIMARY KEY, hash TEXT NOT NULL, updated_at INTEGER NOT NULL);
-- pages deleted from the book, kept whole (the entries row as JSON) until restored or emptied for good;
-- their photos, share card and lock stay where they are while they wait (src/data.ts)
CREATE TABLE IF NOT EXISTS trash (
  id         TEXT PRIMARY KEY,   -- this trashing's own id (a page can be trashed, restored, trashed again)
  entry_id   TEXT NOT NULL,      -- the page's id, kept so a restore brings back the same page and link
  title      TEXT NOT NULL DEFAULT '',
  date       TEXT NOT NULL DEFAULT '',
  payload    TEXT NOT NULL,      -- the whole entries row, as JSON
  deleted_at INTEGER NOT NULL
);
