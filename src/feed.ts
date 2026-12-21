import { Hono } from "hono";
import { cached } from "./cache";
import { journalToday } from "./entries";
import { type Env, type HonoEnv, localDay } from "./env";
import { loadLocks, lockOf } from "./locks";
import { SETTING_DEFAULTS, loadSettings } from "./settings";
import { excerpt } from "./text";

export const pub = new Hono<HonoEnv>();

/* ---------------- RSS, the sitemap, robots: the journal for readers and crawlers ----------------
   Only what a reader may already see goes in: published pages whose day has come, and not one of them
   locked — whole book, that day or the page itself (locks.ts's rule; a locked page doesn't even leave
   its title here, unlike /api/entries where it is at least a date). Answers are kept at the edge like
   the book's page (cache.ts): the key carries the data version and today, so a new page, a lock, a
   setting — or midnight, when a scheduled page's day comes — is a fresh answer, and an unchanged one
   is a 304. The origin is in the answers (absolute links), so it is in the cache key too. */

const xml = (s: string) => s.replace(/[<>&'"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[ch]!);

type FeedRow = { id: string; date: string; title: string; body: string; updated_at: number };

/** published, due, unlocked pages, newest first */
async function feedPages(env: Env): Promise<FeedRow[]> {
  const [{ results }, locks] = await Promise.all([
    env.DB.prepare("SELECT id, date, title, body, updated_at FROM entries WHERE status='published' AND date<=? ORDER BY date DESC, created_at DESC, rowid DESC")
      .bind(journalToday(env)).all<FeedRow>(),
    loadLocks(env),
  ]);
  return results.filter((r) => !lockOf(locks, r));
}

/** the start of a journal day as an instant, for an RSS pubDate (RFC 822, in GMT) */
function pubDate(date: string, timeZone: string): string {
  let at = Date.parse(date + "T12:00:00Z");
  for (let i = 0; i < 3; i++) {
    const day = localDay(timeZone, at);
    if (day.date === date) return new Date(day.start).toUTCString();
    at += (Date.parse(date + "T12:00:00Z") - Date.parse(day.date + "T12:00:00Z"));
  }
  return new Date(Date.parse(date + "T00:00:00Z")).toUTCString();
}

const feedHeaders = (type: string) => new Headers({ "Content-Type": type, "Cache-Control": "public, no-cache" });

pub.get("/rss.xml", (c) => {
  const origin = new URL(c.req.url).origin;
  return cached(c, "rss", origin, async () => {
    const [settings, pages] = await Promise.all([loadSettings(c.env), feedPages(c.env)]);
    const title = settings.siteTitle || SETTING_DEFAULTS.siteTitle;
    const items = pages.slice(0, 50).map((p) => {
      const link = `${origin}/p/${p.id}`;
      return `    <item>
      <title>${xml(p.title || "（无题）")}</title>
      <link>${xml(link)}</link>
      <guid isPermaLink="true">${xml(link)}</guid>
      <pubDate>${pubDate(p.date, c.env.TIMEZONE || "Asia/Shanghai")}</pubDate>
      <description>${xml(excerpt(p.body, 200))}</description>
    </item>`;
    }).join("\n");
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xml(title)}</title>
    <link>${xml(origin + "/")}</link>
    <description>${xml(settings.siteDesc)}</description>
    <language>zh-CN</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <atom:link href="${xml(origin + "/rss.xml")}" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>
`;
    return { body, headers: feedHeaders("application/rss+xml; charset=utf-8") };
  });
});

/* the book's own shelves, beside the pages themselves */
const STATIC_PAGES = ["/", "/timeline/", "/shelf/", "/map/", "/year/", "/tickets/", "/bills/"];

pub.get("/sitemap.xml", (c) => {
  const origin = new URL(c.req.url).origin;
  return cached(c, "sitemap", origin, async () => {
    const pages = await feedPages(c.env);
    const url = (loc: string, lastmod?: string) =>
      `  <url><loc>${xml(loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`;
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${STATIC_PAGES.map((p) => url(origin + p)).join("\n")}
${pages.map((p) => url(`${origin}/p/${p.id}`, new Date(p.updated_at).toISOString().slice(0, 10))).join("\n")}
</urlset>
`;
    return { body, headers: feedHeaders("application/xml; charset=utf-8") };
  });
});

/* robots.txt is answered by the Worker, not a static file, so the Sitemap line can name this site's own
   origin: a fork gets its own domain in it, nothing to edit by hand. The admin is noindex already; it is
   kept out of the crawl here too. */
pub.get("/robots.txt", (c) => {
  const origin = new URL(c.req.url).origin;
  const body = `User-agent: *
Allow: /
Disallow: /admin/
Disallow: /api/

Sitemap: ${origin}/sitemap.xml
`;
  return c.body(body, 200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" });
});
