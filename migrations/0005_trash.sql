-- The trash: deleting a page moves its whole row here (as JSON) instead of deleting it, so it can be
-- restored as it was; only emptying the trash deletes its photos and share card (src/data.ts).
-- The Worker also makes this table on first use, so running this is belt and braces.
-- Run once: npx wrangler d1 execute techo-db --remote --file=migrations/0005_trash.sql
CREATE TABLE IF NOT EXISTS trash (
  id         TEXT PRIMARY KEY,
  entry_id   TEXT NOT NULL,
  title      TEXT NOT NULL DEFAULT '',
  date       TEXT NOT NULL DEFAULT '',
  payload    TEXT NOT NULL,
  deleted_at INTEGER NOT NULL
);
