import { Hono } from "hono";
import { bumpVersion } from "./cache";
import { CARD_KEY, type Entry, type EntryInput, photoCols, photoKeys, rowToEntry, writeEntry } from "./entries";
import { type C, type Env, type HonoEnv, bad, localDay } from "./env";
import { exportSettings } from "./settings";

export const admin = new Hono<HonoEnv>();

/* ---------------- export & trash: the journal's own data, kept safe ----------------
   The diary lives in D1 and its photos in R2, so a backup is one JSON file with every page (drafts too),
   every jot and the settings — never a secret (settings.ts exportSettings leaves the keys and tokens out;
   the AI key and the MCP token sit in rows of their own and are never read here). Photos travel as their
   keys and /img/ paths only: the files themselves stay in R2, matched up by key.
   Deleting a page is soft: the whole row moves to `trash` (its photos, share card and lock stay where
   they are), so a page deleted by mistake — by hand or by an AI over MCP — can be put back as it was.
   Only emptying the trash for good deletes the files. */

const TRASH_DDL = `CREATE TABLE IF NOT EXISTS trash (
  id         TEXT PRIMARY KEY,   -- this trashing's own id (a page can be trashed, restored, trashed again)
  entry_id   TEXT NOT NULL,      -- the page's id, kept so a restore brings back the same page and link
  title      TEXT NOT NULL DEFAULT '',
  date       TEXT NOT NULL DEFAULT '',
  payload    TEXT NOT NULL,      -- the whole entries row, as JSON
  deleted_at INTEGER NOT NULL
)`;
/** the trash table, made on first use: a database from before migrations/0005_trash.sql still works */
export const ensureTrash = (env: Env) => env.DB.prepare(TRASH_DDL).run();

type TrashRow = { id: string; entry_id: string; title: string; date: string; payload: string; deleted_at: number };
export type TrashItem = { id: string; entryId: string; title: string; date: string; deletedAt: number };
const trashItem = (r: TrashRow): TrashItem => ({ id: r.id, entryId: r.entry_id, title: r.title, date: r.date, deletedAt: r.deleted_at });

/** everything, for a backup file. Entries carry their photos' keys and paths; the manifest lists them flat. */
export async function exportData(env: Env) {
  const [{ results: rows }, { results: jots }, settings] = await Promise.all([
    env.DB.prepare("SELECT * FROM entries ORDER BY date ASC, created_at ASC, rowid ASC").all(),
    env.DB.prepare("SELECT id, text, created_at, used_in FROM jots ORDER BY created_at ASC, id ASC").all<{ id: string; text: string; created_at: number; used_in: string }>(),
    exportSettings(env),
  ]);
  const entries = rows.map((r) => {
    const e = rowToEntry(r);
    return { ...e, photos: e.photos.map((p) => ({ ...p, url: `/img/${p.key}` })) };
  });
  return {
    exportedAt: new Date().toISOString(),
    entries,
    photos: entries.flatMap((e) => e.photos.map((p) => ({ key: p.key, url: p.url, entryId: e.id }))),
    jots: jots.map((j) => ({ id: j.id, text: j.text, createdAt: j.created_at, usedIn: j.used_in })),
    settings,
  };
}

/** move a page to the trash (its photos, card and lock stay put, for the restore); null when there is no such page */
export async function softDeleteEntry(env: Env, id: string): Promise<Entry | null> {
  const row = await env.DB.prepare("SELECT * FROM entries WHERE id=?").bind(id).first<Record<string, unknown>>();
  if (!row) return null;
  await ensureTrash(env);
  const e = rowToEntry(row);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO trash (id, entry_id, title, date, payload, deleted_at) VALUES (?,?,?,?,?,?)")
      .bind(crypto.randomUUID(), e.id, e.title, e.date, JSON.stringify(row), Date.now()),
    env.DB.prepare("DELETE FROM entries WHERE id=?").bind(id),
  ]);
  await bumpVersion(env);
  return e;
}

export async function listTrash(env: Env): Promise<TrashItem[]> {
  await ensureTrash(env);
  const { results } = await env.DB.prepare("SELECT id, entry_id, title, date, payload, deleted_at FROM trash ORDER BY deleted_at DESC, rowid DESC").all<TrashRow>();
  return results.map(trashItem);
}

const findTrash = async (env: Env, by: { trashId?: string; entryId?: string }) => {
  await ensureTrash(env);
  // by entry id (MCP restore_entry): the most recent trashing of that page
  return by.trashId
    ? env.DB.prepare("SELECT * FROM trash WHERE id=?").bind(by.trashId).first<TrashRow>()
    : env.DB.prepare("SELECT * FROM trash WHERE entry_id=? ORDER BY deleted_at DESC, rowid DESC LIMIT 1").bind(by.entryId).first<TrashRow>();
};

/** put a trashed page back, same id and link as before. A page with that id already in the book (written
    again since, or restored from another trashing) is a conflict, said plainly, and the trash keeps its copy. */
export async function restoreTrash(env: Env, by: { trashId?: string; entryId?: string }):
  Promise<{ ok: true; entry: Entry } | { ok: false; error: string }> {
  const t = await findTrash(env, by);
  if (!t) return { ok: false, error: "回收站里没有这一页" };
  const there = await env.DB.prepare("SELECT id FROM entries WHERE id=?").bind(t.entry_id).first();
  if (there) return { ok: false, error: "手帐里已经有一页是这个 id 了（多半是恢复过、或重写过），回收站里这份先留着" };
  let payload: Record<string, unknown>;
  try { payload = JSON.parse(t.payload) as Record<string, unknown>; }
  catch { return { ok: false, error: "回收站里这一页的数据坏了，恢复不了" }; }
  const e = rowToEntry(payload);
  const input: EntryInput = { ...e, status: e.status };
  // the row goes back as it was, created/updated times and all; writeEntry drops columns an old database lacks
  await writeEntry((cols) => env.DB.prepare(
    `INSERT INTO entries (id,date,title,latin,stamp,aside,body,note,mood,quote,quote_src,photo_key,photo_cap,stickers,status,created_at,updated_at${cols.map((k) => "," + k).join("")})
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?${",?".repeat(cols.length)})`,
  ).bind(e.id, e.date, e.title, e.latin, e.stamp, e.aside, e.body, e.note, e.mood, e.quote, e.quoteSrc, ...photoCols(e.photos),
    e.stickers.join(","), e.status, e.createdAt, e.updatedAt, ...cols.map((k) => input[k as keyof EntryInput] as string)), input);
  await env.DB.prepare("DELETE FROM trash WHERE id=?").bind(t.id).run();
  await bumpVersion(env);
  return { ok: true, entry: e };
}

/** empty one trashing for good: the trash row, the page's lock, its photos and its share card.
    Returns the R2 keys to delete (the caller deletes them after answering), or null when there is no such row. */
export async function purgeTrash(env: Env, trashId: string): Promise<{ item: TrashItem; keys: string[] } | null> {
  const t = await findTrash(env, { trashId });
  if (!t) return null;
  let keys = [CARD_KEY(t.entry_id)];
  try { keys = [...photoKeys(String((JSON.parse(t.payload) as Record<string, unknown>).photo_key || "")), ...keys]; } catch { /* a broken payload still purges */ }
  await env.DB.prepare("DELETE FROM trash WHERE id=?").bind(t.id).run();
  await env.DB.prepare("DELETE FROM locks WHERE scope=?").bind(t.entry_id).run().catch(() => {});
  await bumpVersion(env);
  return { item: trashItem(t), keys };
}

/** delete R2 objects after the answer (the admin's way), or here and now when there is no execution context */
export async function deleteObjects(c: C, keys: string[]) {
  if (!keys.length || !c.env.PHOTOS) return;
  try { c.executionCtx.waitUntil(c.env.PHOTOS.delete(keys)); }
  catch { await c.env.PHOTOS.delete(keys).catch(() => {}); }   // no execution context (the tests): do it here
}

/* ---------------- the admin's door ---------------- */

admin.get("/api/admin/export", async (c) => {
  const day = localDay(c.env.TIMEZONE || "Asia/Shanghai").date;
  c.header("Cache-Control", "no-store");
  c.header("Content-Disposition", `attachment; filename="techo-export-${day}.json"`);
  return c.json(await exportData(c.env));
});

admin.get("/api/admin/trash", async (c) => {
  c.header("Cache-Control", "no-store");
  return c.json({ trash: await listTrash(c.env) });
});

admin.post("/api/admin/trash/:id/restore", async (c) => {
  const r = await restoreTrash(c.env, { trashId: c.req.param("id") });
  return r.ok ? c.json({ entry: r.entry }) : bad(c, 409, r.error);
});

admin.delete("/api/admin/trash/:id", async (c) => {
  const gone = await purgeTrash(c.env, c.req.param("id"));
  if (!gone) return bad(c, 404, "回收站里没有这一页");
  await deleteObjects(c, gone.keys);
  return c.json({ ok: true });
});
