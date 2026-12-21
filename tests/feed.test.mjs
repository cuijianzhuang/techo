/* RSS, the sitemap, robots, and scheduled pages: only published, due, unlocked pages leave the
   Worker here; a page dated after today is invisible to readers everywhere until its day. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeR2, installCaches, installHtmlRewriter, loadApp, sqliteD1 } from './helpers.mjs';

installHtmlRewriter();
const app = await loadApp();

const row = (o) => ({ id: 'e1', date: '2026-12-20', title: '标题', latin: '', stamp: '记', aside: '', body: '正文 **粗体** 一句。',
  note: '', mood: 'mug', quote: '', quote_src: '', photo_key: '', photo_cap: '', stickers: '', status: 'published',
  place: '', geo: '', weather: '', created_at: 1, updated_at: 1766000000000, ...o });
const ROWS = [
  row({ id: 'old', date: '2026-12-01', title: '旧的一页' }),
  row({ id: 'new', date: '2026-12-20', title: '新的一页 <&> "引号"' }),
  row({ id: 'draft', date: '2026-12-20', title: '草稿页', status: 'draft' }),
  row({ id: 'locked', date: '2026-12-19', title: '锁着的页' }),
  row({ id: 'daylocked', date: '2026-12-18', title: '整天锁的页' }),
  row({ id: 'future', date: '2999-01-01', title: '定时页', body: '还没到日子' }),
];
const env = async (locks = [{ scope: 'locked', hash: 'x' }, { scope: 'd-2026-12-18', hash: 'x' }]) => ({
  DB: await sqliteD1({ entries: ROWS, locks, settings: { siteTitle: '我的 <手帐> & 日记', siteDesc: '写 & 记' } }),
  PHOTOS: fakeR2({}),
  TIMEZONE: 'Asia/Shanghai', GITHUB_CLIENT_ID: 'i', ADMIN_GITHUB_LOGIN: 'me', GITHUB_CLIENT_SECRET: 's',
});
const get = async (path, e, headers = {}) => app.fetch(new Request('https://journal.example' + path, { headers }), e);

test('rss: published, due and unlocked only, newest first, escaped, with a compliant pubDate', async () => {
  const r = await get('/rss.xml', await env());
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/rss\+xml/);
  const xml = await r.text();
  assert.match(xml, /<title>我的 &lt;手帐&gt; &amp; 日记<\/title>/);
  assert.match(xml, /<description>写 &amp; 记<\/description>/);
  assert.match(xml, /rel="self"/);
  const titles = [...xml.matchAll(/<item>\s*<title>([^<]*)<\/title>/g)].map((m) => m[1]);
  assert.deepEqual(titles, ['新的一页 &lt;&amp;&gt; &quot;引号&quot;', '旧的一页']);
  for (const gone of ['草稿页', '锁着的页', '整天锁的页', '定时页']) assert.ok(!xml.includes(gone), gone);
  assert.match(xml, /<link>https:\/\/journal\.example\/p\/new<\/link>/);
  assert.match(xml, /<guid isPermaLink="true">https:\/\/journal\.example\/p\/new<\/guid>/);
  // 2026-12-20 in Asia/Shanghai starts 2026-12-19 16:00 GMT, a Saturday
  assert.match(xml, /<pubDate>Sat, 19 Dec 2026 16:00:00 GMT<\/pubDate>/);
  assert.match(xml, /<description>正文 粗体 一句。<\/description>/);   // plain text, no markdown marks
  assert.ok(r.headers.get('etag'));
  const again = await get('/rss.xml', await env(), { 'if-none-match': r.headers.get('etag') });
  assert.equal(again.status, 304);
});

test('rss: the whole book locked means an empty channel', async () => {
  const xml = await (await get('/rss.xml', await env([{ scope: 'book', hash: 'x' }]))).text();
  assert.ok(!xml.includes('<item>'));
  assert.ok(!xml.includes('旧的一页'));
});

test('sitemap: the shelves and the same pages as the feed, with lastmod', async () => {
  const r = await get('/sitemap.xml', await env());
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/xml/);
  const xml = await r.text();
  for (const p of ['/', '/timeline/', '/shelf/', '/map/', '/year/', '/tickets/', '/bills/', '/p/new', '/p/old'])
    assert.ok(xml.includes(`<loc>https://journal.example${p}</loc>`), p);
  for (const gone of ['/p/draft', '/p/locked', '/p/daylocked', '/p/future']) assert.ok(!xml.includes(gone), gone);
  assert.match(xml, /<loc>https:\/\/journal\.example\/p\/new<\/loc><lastmod>2025-12-17<\/lastmod>/);
});

test('robots: answered by the Worker, so the Sitemap line names this origin', async () => {
  const r = await get('/robots.txt', await env());
  assert.equal(r.status, 200);
  const txt = await r.text();
  assert.match(txt, /User-agent: \*/);
  assert.match(txt, /Disallow: \/admin\//);
  assert.match(txt, /Sitemap: https:\/\/journal\.example\/sitemap\.xml/);
});

test('a scheduled page is invisible to readers everywhere, and plain to the admin', async () => {
  const e = { ...(await env()), DEV_BYPASS_AUTH: '1' };
  for (const view of ['', '?view=index', '?view=map', '?view=cards', '?limit=10']) {
    const { entries } = await (await get('/api/entries' + view, e)).json();
    assert.ok(!entries.some((x) => x.id === 'future'), view || 'full');
  }
  assert.equal((await get('/p/future', e)).status, 404);
  assert.equal((await get('/card/future.jpg', e)).status, 404);
  // the admin still sees it, and it carries no share card yet
  const admin = await app.fetch(new Request('http://localhost:8787/api/admin/entries'), e);
  const mine = (await admin.json()).entries.find((x) => x.id === 'future');
  assert.equal(mine.status, 'published');
  assert.equal(mine.hasCard, false);
});

test('the edge cache key carries today, so a scheduled page appears at midnight with no write', async () => {
  const cache = installCaches();
  const e = await env();
  await get('/api/entries?view=index', e);
  await get('/rss.xml', e);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
  assert.ok(cache.keys().length >= 2);
  for (const k of cache.keys()) assert.ok(k.includes('/' + today + '?'), k);
  const hit = await get('/rss.xml', e);
  assert.equal(hit.headers.get('x-cache'), 'HIT');
});
