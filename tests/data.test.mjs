/* Export & trash (src/data.ts): a backup JSON with everything but the secrets, and deleting a page
   softly — it waits in the trash, photos, card and lock untouched, until restored or emptied for good.
   Also hasCard on the admin's entries: which published, unlocked pages already have a share card. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeR2, installHtmlRewriter, loadApp, sqliteD1 } from './helpers.mjs';

installHtmlRewriter();
const app = await loadApp();
const PHOTO = 'p/2026/12/01/00000000-0000-0000-0000-000000000000.jpg';
const row = (o) => ({ id: 'e1', date: '2026-12-01', title: '一页', latin: '', stamp: '记', aside: '', body: '正文',
  note: '', mood: 'mug', quote: '', quote_src: '', photo_key: '', photo_cap: '', stickers: '',
  status: 'published', place: '', geo: '', weather: '', created_at: 1, updated_at: 2, ...o });

async function world({ entries = [], objects = {}, settings = {}, locks = [], schema } = {}) {
  const DB = await sqliteD1({ entries, locks, settings, ...(schema ? { schema } : {}) });
  const PHOTOS = fakeR2(objects);
  const env = { DB, PHOTOS, TIMEZONE: 'Asia/Shanghai', GITHUB_CLIENT_ID: 'i', ADMIN_GITHUB_LOGIN: 'me', GITHUB_CLIENT_SECRET: 's', DEV_BYPASS_AUTH: '1' };
  const admin = (method, path) => app.fetch(new Request('http://localhost:8787' + path, { method }), env);
  return { env, DB, PHOTOS, admin };
}

test('export: every page (drafts too), the jots, the settings — and not one secret', async () => {
  const w = await world({
    entries: [row({ id: 'pub', photo_key: PHOTO, photo_cap: '一张' }), row({ id: 'draft', title: '草稿页', status: 'draft', date: '2026-12-02' })],
    settings: {
      siteTitle: '我的手帐', aiFormat: 'openai', aiBaseUrl: 'https://api.example/v1', aiModel: 'm1',
      metingToken: 'meting-secret', qweatherKey: 'qweather-secret', qweatherHost: 'abc.re.qweatherapi.com',
      aiApiKey: 'ai-secret', mcpToken: 'mcp-secret',
    },
  });
  await w.DB.prepare("INSERT INTO jots (id, text, created_at, used_in) VALUES ('j1','记一句', 5, '')").run();
  const r = await w.admin('GET', '/api/admin/export');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-disposition'), /attachment; filename="techo-export-\d{4}-\d{2}-\d{2}\.json"/);
  const text = await r.text(), data = JSON.parse(text);
  assert.deepEqual(data.entries.map((e) => e.id), ['pub', 'draft']);            // drafts travel too
  assert.deepEqual(data.entries[0].photos, [{ key: PHOTO, cap: '一张', url: '/img/' + PHOTO }]);
  assert.deepEqual(data.photos, [{ key: PHOTO, url: '/img/' + PHOTO, entryId: 'pub' }]);   // the manifest
  assert.deepEqual(data.jots, [{ id: 'j1', text: '记一句', createdAt: 5, usedIn: '' }]);
  assert.equal(data.settings.siteTitle, '我的手帐');
  assert.equal(data.settings.aiModel, 'm1');                                     // the AI's shape may travel
  for (const secret of ['meting-secret', 'qweather-secret', 'ai-secret', 'mcp-secret'])
    assert.equal(text.includes(secret), false, secret);
  for (const key of ['metingToken', 'qweatherKey', 'aiApiKey', 'mcpToken'])
    assert.equal(key in data.settings, false, key);
});

test('the trash: soft delete, restore as it was, empty for good', async () => {
  const w = await world({
    entries: [row({ id: 'e1', photo_key: PHOTO, photo_cap: '一张' })],
    objects: { [PHOTO]: { bytes: 'x' }, 'cards/e1.jpg': { bytes: 'x' } },
    locks: [{ scope: 'e1', hash: 'h' }],
  });
  // delete: the page leaves the book, everything else stays
  const del = await w.admin('DELETE', '/api/admin/entries/e1');
  assert.deepEqual(await del.json(), { ok: true, trashed: true });
  assert.deepEqual((await (await w.admin('GET', '/api/admin/entries')).json()).entries, []);
  assert.equal(w.PHOTOS.kept.has(PHOTO), true);                                 // photo and card wait with it
  assert.equal(w.PHOTOS.kept.has('cards/e1.jpg'), true);
  const trash = (await (await w.admin('GET', '/api/admin/trash')).json()).trash;
  assert.equal(trash.length, 1);
  assert.deepEqual([trash[0].entryId, trash[0].title, trash[0].date], ['e1', '一页', '2026-12-01']);
  assert.ok(trash[0].deletedAt > 0);
  // restore: back as it was, same id, same photo, lock still on
  const back = await w.admin('POST', `/api/admin/trash/${trash[0].id}/restore`);
  assert.equal(back.status, 200);
  const entries = (await (await w.admin('GET', '/api/admin/entries')).json()).entries;
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0].photos, [{ key: PHOTO, cap: '一张' }]);
  assert.equal(entries[0].locked, true);
  assert.deepEqual((await (await w.admin('GET', '/api/admin/trash')).json()).trash, []);
  // delete again and empty for good: trash row, lock, photo and card all go
  await w.admin('DELETE', '/api/admin/entries/e1');
  const again = (await (await w.admin('GET', '/api/admin/trash')).json()).trash;
  assert.equal((await w.admin('DELETE', `/api/admin/trash/${again[0].id}`)).status, 200);
  assert.deepEqual((await (await w.admin('GET', '/api/admin/trash')).json()).trash, []);
  assert.equal(w.PHOTOS.kept.has(PHOTO), false);
  assert.equal(w.PHOTOS.kept.has('cards/e1.jpg'), false);
  assert.equal(await w.DB.prepare("SELECT scope FROM locks WHERE scope='e1'").first(), null);
  // gone is gone: restoring or emptying what isn't there says so
  assert.equal((await w.admin('POST', `/api/admin/trash/${again[0].id}/restore`)).status, 409);
  assert.equal((await w.admin('DELETE', `/api/admin/trash/${again[0].id}`)).status, 404);
  assert.equal((await w.admin('DELETE', '/api/admin/entries/e1')).status, 404);
});

test('restore refuses when a page with that id is already in the book, and keeps the trash copy', async () => {
  const w = await world({ entries: [row({ id: 'e1' })] });
  await w.admin('DELETE', '/api/admin/entries/e1');
  const [t] = (await (await w.admin('GET', '/api/admin/trash')).json()).trash;
  // the id was taken again (restored from elsewhere, rewritten…)
  await w.DB.prepare("INSERT INTO entries (id, date, title, created_at, updated_at) VALUES ('e1','2026-12-03','新的一页',3,3)").run();
  const r = await w.admin('POST', `/api/admin/trash/${t.id}/restore`);
  assert.equal(r.status, 409);
  assert.match((await r.json()).error, /已经有一页/);
  assert.equal((await (await w.admin('GET', '/api/admin/trash')).json()).trash.length, 1);   // still kept
});

test('a database from before the trash migration: the table is made on first use', async () => {
  const noTrash = (sql) => sql.replace(/-- pages deleted[\s\S]*?CREATE TABLE IF NOT EXISTS trash \([\s\S]*?\);\n/, '');
  const w = await world({ entries: [row({ id: 'e1' })], schema: noTrash });
  assert.equal((await w.admin('DELETE', '/api/admin/entries/e1')).status, 200);
  const trash = (await (await w.admin('GET', '/api/admin/trash')).json()).trash;
  assert.equal(trash.length, 1);
  assert.equal((await w.admin('POST', `/api/admin/trash/${trash[0].id}/restore`)).status, 200);
});

test('hasCard: only a published, unlocked page with a card in R2 counts', async () => {
  const w = await world({
    entries: [
      row({ id: 'carded' }), row({ id: 'bare', date: '2026-12-02' }),
      row({ id: 'locked', date: '2026-12-03' }), row({ id: 'draft', date: '2026-12-04', status: 'draft' }),
      row({ id: 'daylocked', date: '2026-12-05' }),
    ],
    objects: { 'cards/carded.jpg': { bytes: 'x' }, 'cards/locked.jpg': { bytes: 'x' }, 'cards/draft.jpg': { bytes: 'x' }, 'cards/daylocked.jpg': { bytes: 'x' } },
    locks: [{ scope: 'locked', hash: 'h' }, { scope: 'd-2026-12-05', hash: 'h' }],
  });
  const entries = (await (await w.admin('GET', '/api/admin/entries')).json()).entries;
  assert.deepEqual(Object.fromEntries(entries.map((e) => [e.id, e.hasCard])),
    { carded: true, bare: false, locked: false, draft: false, daylocked: false });
  // the whole book locked: no page may share a card
  const w2 = await world({ entries: [row({ id: 'carded' })], objects: { 'cards/carded.jpg': { bytes: 'x' } }, locks: [{ scope: 'book', hash: 'h' }] });
  assert.equal((await (await w2.admin('GET', '/api/admin/entries')).json()).entries[0].hasCard, false);
});
