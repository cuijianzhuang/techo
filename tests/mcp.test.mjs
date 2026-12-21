/* /api/mcp: an AI client's door into the journal — the Bearer token (generated in the admin, or a Worker
   secret), the JSON-RPC handshake, and the tools that write a page and publish it in one call. The admin's
   token endpoints are here too: generating retires the old token at once, deleting revokes it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeR2, installHtmlRewriter, loadApp, sqliteD1 } from './helpers.mjs';

installHtmlRewriter();
const app = await loadApp();
const TOKEN = 'techo_mcp_test';
const PHOTO = 'p/2026/12/01/00000000-0000-0000-0000-000000000000.jpg';
const row = (o) => ({ id: 'old', date: '2026-12-01', title: '旧的一页', latin: '', stamp: '记', aside: '月初', body: '旧正文',
  note: '', mood: 'mug', quote: '', quote_src: '', photo_key: PHOTO, photo_cap: '一张', stickers: 'cat',
  status: 'published', place: '', geo: '', weather: '', created_at: 1, updated_at: 2, ...o });

const makeEnv = async (over = {}) => ({
  DB: await sqliteD1({ entries: [row({})], settings: { mcpToken: TOKEN } }),
  PHOTOS: fakeR2({ [PHOTO]: { bytes: 'x' }, 'cards/old.jpg': { bytes: 'x' } }),
  TIMEZONE: 'Asia/Shanghai', GITHUB_CLIENT_ID: 'i', ADMIN_GITHUB_LOGIN: 'me', GITHUB_CLIENT_SECRET: 's',
  ...over,
});
const rpc = async (env, body, { token = TOKEN, origin = 'https://journal.example' } = {}) => {
  const r = await app.fetch(new Request(origin + '/api/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }), env);
  return { status: r.status, body: await r.json().catch(() => null) };
};
const call = async (env, name, args = {}, opts) => {
  const { status, body } = await rpc(env, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, opts);
  assert.equal(status, 200, name);
  return body.result;
};
const toolJson = (result) => JSON.parse(result.content[0].text);

test('no token configured, none given, or the wrong one: 401, and it says where to generate one', async () => {
  const bare = await makeEnv({ DB: await sqliteD1({}) });
  for (const [env, token] of [[bare, TOKEN], [await makeEnv(), null], [await makeEnv(), 'techo_mcp_wrong']]) {
    const { status, body } = await rpc(env, { jsonrpc: '2.0', id: 1, method: 'tools/list' }, { token });
    assert.equal(status, 401);
    assert.match(body.error.message, /手帐设置 → 接入服务 → MCP/);
  }
  // a Worker secret works when the admin has generated none
  const secret = await makeEnv({ DB: await sqliteD1({}), MCP_TOKEN: 'from-secret' });
  assert.equal((await rpc(secret, { jsonrpc: '2.0', id: 1, method: 'ping' }, { token: 'from-secret' })).status, 200);
});

test('the handshake: initialize, notifications, ping, and what is refused', async () => {
  const env = await makeEnv();
  const init = await rpc(env, { jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } } });
  assert.equal(init.body.result.protocolVersion, '2025-06-18');
  assert.deepEqual(init.body.result.capabilities, { tools: {} });
  assert.equal(init.body.result.serverInfo.name, 'techo');
  assert.match(init.body.result.instructions, /第一人称/);
  assert.match(init.body.result.instructions, /涂鸦贴纸/);        // the illustration styles ride along
  assert.match(init.body.result.instructions, /印章红/);
  assert.match(init.body.result.instructions, /upload_photo/);
  const noVersion = await rpc(env, { jsonrpc: '2.0', id: 0, method: 'initialize', params: {} });
  assert.equal(noVersion.body.result.protocolVersion, '2025-03-26');
  assert.equal((await rpc(env, { jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  assert.deepEqual((await rpc(env, { jsonrpc: '2.0', id: 2, method: 'ping' })).body.result, {});
  assert.equal((await rpc(env, { jsonrpc: '2.0', id: 3, method: 'resources/list' })).body.error.code, -32601);
  assert.equal((await rpc(env, 'not json')).body.error.code, -32700);
  assert.equal((await rpc(env, [{ jsonrpc: '2.0', id: 1, method: 'ping' }])).body.error.code, -32600);
  const get = await app.fetch(new Request('https://journal.example/api/mcp'), env);
  assert.equal(get.status, 405);
});

test('tools/list: all fourteen, with schemas an AI can fill in', async () => {
  const env = await makeEnv();
  const { body } = await rpc(env, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  const tools = body.result.tools;
  assert.deepEqual(tools.map((t) => t.name),
    ['list_entries', 'get_entry', 'upload_photo', 'create_entry', 'update_entry', 'publish_entry', 'unpublish_entry', 'delete_entry', 'restore_entry',
      'add_jot', 'list_jots', 'delete_jot', 'cleanup_orphan_photos', 'export_entries']);
  const create = tools.find((t) => t.name === 'create_entry');
  assert.deepEqual(create.inputSchema.required, ['title']);
  assert.match(create.inputSchema.properties.stickers.description, /laptop（电脑\/写代码）/);
  assert.deepEqual(create.inputSchema.properties.status.enum, ['published', 'draft']);
  assert.equal(create.inputSchema.properties.photos.maxItems, 3);
  assert.deepEqual(tools.find((t) => t.name === 'upload_photo').inputSchema.required, ['data']);
  const unknown = await rpc(env, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'nope', arguments: {} } });
  assert.equal(unknown.body.error.code, -32602);
});

test('create_entry publishes by default, and list/get read it back', async () => {
  const env = await makeEnv();
  const made = toolJson(await call(env, 'create_entry', {
    title: 'MCP 写的一页', body: '今天让 AI 替我写。\n\n一句话就发出来了。', date: '2026-12-21',
    latin: 'written by ai', aside: '周一', stamp: '新', note: '一键发布。', mood: 'sleep', stickers: ['laptop', 'star'],
  }));
  assert.equal(made.status, 'published');
  assert.equal(made.date, '2026-12-21');
  assert.equal(made.url, 'https://journal.example/p/' + made.id);
  const list = toolJson(await call(env, 'list_entries', {}));
  assert.deepEqual(list.map((e) => e.title), ['MCP 写的一页', '旧的一页']);   // newest first
  assert.equal(list[0].body, undefined);                                       // summaries, no body
  const got = toolJson(await call(env, 'get_entry', { id: made.id }));
  assert.equal(got.body, '今天让 AI 替我写。\n\n一句话就发出来了。');
  assert.deepEqual(got.stickers, ['laptop', 'star']);
  assert.equal(got.url, made.url);
  // no date given: today, in the journal's zone
  const today = toolJson(await call(env, 'create_entry', { title: '今天', body: 'x' }));
  assert.match(today.date, /^\d{4}-\d{2}-\d{2}$/);
});

test('create_entry as a draft, and what cleanEntry refuses is a tool error, not a page', async () => {
  const env = await makeEnv();
  const draft = toolJson(await call(env, 'create_entry', { title: '先存草稿', body: 'x', status: 'draft' }));
  assert.equal(draft.status, 'draft');
  assert.deepEqual(toolJson(await call(env, 'list_entries', { status: 'draft' })).map((e) => e.id), [draft.id]);
  for (const args of [{ title: 'x', stickers: ['nope'] }, { title: '题'.repeat(31) }, { body: '没有标题' }, { title: 'x', mood: 'happy' }]) {
    const r = await call(env, 'create_entry', args);
    assert.equal(r.isError, true, JSON.stringify(args));
  }
  assert.equal(toolJson(await call(env, 'list_entries', { limit: 100 })).length, 2);   // nothing extra was written
});

test('update_entry merges what is given and keeps the photos; publish/unpublish/delete', async () => {
  const env = await makeEnv();
  const edited = toolJson(await call(env, 'update_entry', { id: 'old', title: '改过的标题' }));
  assert.equal(edited.title, '改过的标题');
  assert.equal(edited.body, '旧正文');                          // untouched fields stay
  assert.deepEqual(edited.photos, [{ key: PHOTO, cap: '一张' }]);   // and so do the photos
  assert.equal((await call(env, 'update_entry', { id: 'gone', title: 'x' })).isError, true);
  assert.equal(toolJson(await call(env, 'unpublish_entry', { id: 'old' })).status, 'draft');
  const back = toolJson(await call(env, 'publish_entry', { id: 'old' }));
  assert.equal(back.status, 'published');
  assert.equal(back.url, 'https://journal.example/p/old');
  // delete is soft: the page waits in the trash, photo and card untouched, until restored
  const gone = toolJson(await call(env, 'delete_entry', { id: 'old' }));
  assert.deepEqual([gone.ok, gone.id, gone.title, gone.trashed], [true, 'old', '改过的标题', true]);
  assert.equal((await call(env, 'get_entry', { id: 'old' })).isError, true);
  assert.equal(env.PHOTOS.kept.has(PHOTO), true);
  assert.equal(env.PHOTOS.kept.has('cards/old.jpg'), true);
  const back2 = toolJson(await call(env, 'restore_entry', { id: 'old' }));
  assert.equal(back2.title, '改过的标题');
  assert.deepEqual(back2.photos, [{ key: PHOTO, cap: '一张' }]);
  assert.equal((await call(env, 'restore_entry', { id: 'old' })).isError, true);   // nothing left in the trash
  assert.equal((await call(env, 'delete_entry', { id: 'gone' })).isError, true);
});

/* a real 1×1 PNG, so the fixture passes the production magic-number sniffing, not just the test's word for it */
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const PHOTO_KEY_RE = /^p\/\d{4}\/\d{2}\/\d{2}\/[0-9a-f-]{36}\.(jpg|png|webp|gif)$/;

test('upload_photo: base64 in, a key out; the magic decides the type, junk is a tool error', async () => {
  const env = await makeEnv();
  const up = toolJson(await call(env, 'upload_photo', { data: PNG_B64, date: '2026-12-21' }));
  assert.match(up.key, /^p\/2026\/12\/21\/[0-9a-f-]{36}\.png$/);
  assert.equal(up.url, '/img/' + up.key);
  assert.equal(up.bytes, Buffer.from(PNG_B64, 'base64').length);
  assert.equal(env.PHOTOS.kept.get(up.key).type, 'image/png');
  // a data: prefix is fine, and its claimed type is ignored (this one lies: jpeg, the bytes are png)
  const prefixed = toolJson(await call(env, 'upload_photo', { data: 'data:image/jpeg;base64,' + PNG_B64 }));
  assert.match(prefixed.key, PHOTO_KEY_RE);
  assert.ok(prefixed.key.endsWith('.png'));
  for (const data of ['!!!not-base64!!!', '', Buffer.from('hello, not a picture').toString('base64'), 42]) {
    assert.equal((await call(env, 'upload_photo', { data })).isError, true, JSON.stringify(data).slice(0, 40));
  }
  // over 10MB: refused before it is even decoded
  const big = await call(env, 'upload_photo', { data: 'A'.repeat(Math.ceil(10 * 1024 * 1024 / 3) * 4 + 100) });
  assert.equal(big.isError, true);
  assert.match(big.content[0].text, /10MB/);
});

test('create_entry with a photo, and update_entry photos: kept, replaced, cleared', async () => {
  const env = await makeEnv();
  const up = toolJson(await call(env, 'upload_photo', { data: PNG_B64, date: '2026-12-21' }));
  const made = toolJson(await call(env, 'create_entry', {
    title: '带图的一页', body: '配了插画。', date: '2026-12-21', photos: [{ key: up.key, cap: '深夜书桌' }],
  }));
  assert.equal(made.status, 'published');
  assert.deepEqual(toolJson(await call(env, 'get_entry', { id: made.id })).photos, [{ key: up.key, cap: '深夜书桌' }]);
  // a key that isn't a photo key is refused by cleanEntry, and nothing is written
  assert.equal((await call(env, 'create_entry', { title: 'x', photos: [{ key: 'nope.png', cap: '' }] })).isError, true);
  // update without photos keeps the old page's photo (also covered above); giving photos replaces the table
  const swapped = toolJson(await call(env, 'update_entry', { id: 'old', photos: [{ key: up.key, cap: '换一张' }] }));
  assert.deepEqual(swapped.photos, [{ key: up.key, cap: '换一张' }]);
  assert.equal(env.PHOTOS.kept.has(PHOTO), false);            // the replaced file is deleted
  const cleared = toolJson(await call(env, 'update_entry', { id: 'old', photos: [] }));
  assert.deepEqual(cleared.photos, []);                       // an empty array takes them all off
  assert.equal(env.PHOTOS.kept.has(up.key), false);
  const still = toolJson(await call(env, 'update_entry', { id: 'old', title: '还是没图' }));
  assert.deepEqual(still.photos, []);                         // and not giving photos keeps it that way
});

test('export_entries: the whole journal as JSON, and no secret rides along', async () => {
  const env = await makeEnv({
    DB: await sqliteD1({
      entries: [row({}), row({ id: 'draft', title: '草稿', status: 'draft', date: '2026-12-02', photo_key: '', photo_cap: '' })],
      settings: { mcpToken: TOKEN, aiApiKey: 'ai-secret', metingToken: 'meting-secret', qweatherKey: 'qw-secret', siteTitle: '我的手帐' },
    }),
  });
  await env.DB.prepare("INSERT INTO jots (id, text, created_at, used_in) VALUES ('j1','记一句', 5, '')").run();
  const r = await call(env, 'export_entries', {});
  const text = r.content[0].text, data = JSON.parse(text);
  assert.deepEqual(data.entries.map((e) => e.id), ['old', 'draft']);
  assert.deepEqual(data.photos, [{ key: PHOTO, url: '/img/' + PHOTO, entryId: 'old' }]);
  assert.equal(data.jots[0].text, '记一句');
  assert.equal(data.settings.siteTitle, '我的手帐');
  for (const secret of [TOKEN, 'ai-secret', 'meting-secret', 'qw-secret'])
    assert.equal(text.includes(secret), false, secret);
});

test('upload_photo over 2MB is taken, with a warning to shrink the next one', async () => {
  const env = await makeEnv();
  const png = Buffer.from(PNG_B64, 'base64');
  const big = Buffer.concat([png, Buffer.alloc(2 * 1024 * 1024)]);   // a PNG header and a lot of nothing
  const up = toolJson(await call(env, 'upload_photo', { data: big.toString('base64') }));
  assert.ok(up.key.endsWith('.png'));
  assert.match(up.warning, /2MB/);
  const small = toolJson(await call(env, 'upload_photo', { data: PNG_B64 }));
  assert.equal(small.warning, undefined);
});

test('the admin token endpoints: login first, then generate / revoke, and the old token dies at once', async () => {
  const env = await makeEnv({ DEV_BYPASS_AUTH: '1' });
  const admin = (method, origin = 'http://localhost:8787') =>
    app.fetch(new Request(origin + '/api/admin/mcp/token', { method }), env);
  // away from localhost the bypass does nothing: the login gate answers
  assert.equal((await admin('GET', 'https://journal.example')).status, 401);
  const before = await (await admin('GET')).json();
  assert.deepEqual([before.tokenSet, before.source], [true, 'admin']);
  assert.equal(before.tail, TOKEN.slice(-4));
  const made = await (await admin('POST')).json();
  assert.match(made.token, /^techo_mcp_[\w-]{40,}$/);
  assert.equal((await rpc(env, { jsonrpc: '2.0', id: 1, method: 'ping' }, { token: TOKEN })).status, 401);        // old: dead
  assert.equal((await rpc(env, { jsonrpc: '2.0', id: 1, method: 'ping' }, { token: made.token })).status, 200);   // new: in
  const status = await (await admin('GET')).json();
  assert.equal(status.tail, made.token.slice(-4));
  assert.equal(JSON.stringify(status).includes(made.token), false);   // the full token is shown once, never again
  const revoked = await (await admin('DELETE')).json();
  assert.deepEqual([revoked.tokenSet, revoked.source], [false, '']);
  assert.equal((await rpc(env, { jsonrpc: '2.0', id: 1, method: 'ping' }, { token: made.token })).status, 401);
});

test('a future date is a scheduled page: it says so, and list marks it', async () => {
  const env = await makeEnv();
  const made = toolJson(await call(env, 'create_entry', { title: '明天的页', body: 'x', date: '2999-01-01' }));
  assert.equal(made.status, 'published');
  assert.equal(made.scheduled, true);
  assert.equal(made.publishDate, '2999-01-01');
  const list = toolJson(await call(env, 'list_entries', {}));
  assert.equal(list.find((e) => e.id === made.id).scheduled, true);
  assert.equal(list.find((e) => e.id === 'old').scheduled, undefined);
  const draft = toolJson(await call(env, 'create_entry', { title: '未来草稿', body: 'x', date: '2999-01-02', status: 'draft' }));
  assert.equal(draft.scheduled, undefined);
});

test('jots: add, list, delete — and the admin rules on length', async () => {
  const env = await makeEnv();
  const jot = toolJson(await call(env, 'add_jot', { text: '站会说今天修缓存 #laptop' }));
  assert.ok(jot.id);
  assert.equal(jot.text, '站会说今天修缓存 #laptop');
  assert.equal(jot.usedIn, '');
  const list = toolJson(await call(env, 'list_jots', {})).jots;
  assert.deepEqual(list.map((j) => j.id), [jot.id]);
  assert.equal((await call(env, 'add_jot', { text: '  ' })).isError, true);
  assert.equal((await call(env, 'add_jot', { text: '句'.repeat(1001) })).isError, true);
  assert.deepEqual(toolJson(await call(env, 'delete_jot', { id: jot.id })), { ok: true, id: jot.id });
  assert.deepEqual(toolJson(await call(env, 'list_jots', {})).jots, []);
  assert.equal((await call(env, 'delete_jot', { id: jot.id })).isError, true);
});

test('orphan photos: preview, dry run deletes nothing, the real run rechecks', async () => {
  const ORPHAN = 'p/2026/12/21/11111111-1111-1111-1111-111111111111.webp';
  const COVER = 'p/2026/12/21/22222222-2222-2222-2222-222222222222.jpg';
  const TRASHED = 'p/2026/12/21/33333333-3333-3333-3333-333333333333.jpg';
  const env = await makeEnv({
    DB: await sqliteD1({ entries: [row({})], settings: { mcpToken: TOKEN, coverPhotos: COVER } }),
    PHOTOS: fakeR2({
      [PHOTO]: { bytes: 'used by a page' }, [COVER]: { bytes: 'cover' }, [TRASHED]: { bytes: 'in the trash' },
      [ORPHAN]: { bytes: 'orphan!' }, 'cards/old.jpg': { bytes: 'card' }, 'fonts/x.woff2': { bytes: 'font' },
    }),
  });
  // a trashed page still points at its photo
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS trash (id TEXT PRIMARY KEY, entry_id TEXT, title TEXT, date TEXT, payload TEXT, deleted_at INTEGER)").run();
  await env.DB.prepare("INSERT INTO trash VALUES ('t1','gone','删掉的','2026-12-01',?,1)")
    .bind(JSON.stringify({ photo_key: TRASHED })).run();

  const preview = toolJson(await call(env, 'cleanup_orphan_photos', {}));
  assert.equal(preview.dryRun, true);
  assert.equal(preview.count, 1);
  assert.deepEqual(preview.orphans.map((o) => o.key), [ORPHAN]);
  assert.equal(preview.totalBytes, 7);
  assert.ok(env.PHOTOS.kept.has(ORPHAN));                       // dry run deleted nothing

  // the admin preview agrees, and its delete rechecks: a key attached since is kept
  const admin = (method, path, body) => app.fetch(new Request('http://localhost:8787' + path,
    { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }),
    { ...env, DEV_BYPASS_AUTH: '1' });
  const seen = await (await admin('GET', '/api/admin/photos/orphans')).json();
  assert.deepEqual(seen.orphans.map((o) => o.key), [ORPHAN]);
  const refused = await (await admin('POST', '/api/admin/photos/orphans/delete', { keys: [PHOTO, COVER, TRASHED, 'cards/old.jpg'] })).json();
  assert.equal(refused.deleted, 0);
  assert.equal(refused.kept.length, 4);

  const done = toolJson(await call(env, 'cleanup_orphan_photos', { dryRun: false }));
  assert.equal(done.deleted, 1);
  assert.ok(!env.PHOTOS.kept.has(ORPHAN));
  for (const k of [PHOTO, COVER, TRASHED, 'cards/old.jpg', 'fonts/x.woff2']) assert.ok(env.PHOTOS.kept.has(k), k);
});
