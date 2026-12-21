import { Hono } from "hono";
import { isLocal } from "./auth";
import { bumpVersion } from "./cache";
import { b64url, sameText } from "./crypto";
import {
  CARD_KEY, HttpError, LIMITS, STICKER_LABELS, cleanEntry, photoCols, photoKeys, rowToEntry, writeEntry,
  type Entry, type EntryInput,
} from "./entries";
import { type C, type HonoEnv, MCP_TOKEN_ROW, localDay, mcpTokenStatus, currentMcpToken } from "./env";

/* MCP (Model Context Protocol), so an AI client — Claude Code, Codex, any MCP client — can write the journal
   itself: list the pages, write one and publish it in one call. Streamable HTTP, stateless: one JSON-RPC 2.0
   request in, one JSON answer out, no SSE and no session to keep (a GET, which is how a client asks for the
   stream, is a 405). The endpoint is its own door, not the admin's: it asks for a Bearer token generated in
   手帐设置 → 接入服务 → MCP (env.ts currentMcpToken), and until one exists it answers 401 to everyone. */
export const pub = new Hono<HonoEnv>();
export const admin = new Hono<HonoEnv>();

const INSTRUCTIONS = [
  "这是 techo 手帐：主人的一本网页日记，一页一天（也可以一天多页）。用 create_entry 写一页并直接发布（status 默认 published），或先存草稿（status: \"draft\"）等主人看过。",
  "写作口吻：第一人称、平实温暖，像自己记给自己看，不写工作汇报、不列清单、不写代码和路径。正文 150–250 字、2–3 段；标题 8 个字以内最好看（最多 30 字）。",
  "字段：title 标题；latin 一句英文小注；aside 页眉小字（如「周一，忙而有序」，15 字以内）；stamp 印章（一个汉字）；note 页边便签（30 字以内）；mood 小咖（mug 醒着 / sleep 睡着 / none 不出场）；stickers 插画 0–2 个；place 地点、weather 天气（不知道就留空，不要编造）；quote 页脚引文、quoteSrc 出处；date 日期 YYYY-MM-DD（不填是今天）。",
  "写之前可以先 list_entries 看看那天是不是已经有一页，避免重复；改一页用 update_entry，只传要改的字段。",
].join("\n");

const stickerList = Object.entries(STICKER_LABELS).map(([k, v]) => `${k}（${v}）`).join("、");
const str = (description: string, max?: number) => ({ type: "string", description, ...(max ? { maxLength: max } : {}) });
/* the fields a page is written with, shared by create_entry and update_entry (the photos are the admin's alone) */
const pageFields = {
  title: str(`标题，8 个字以内最好看（最多 ${LIMITS.title} 字）`, LIMITS.title),
  body: str("正文，第一人称、平实，150–250 字、2–3 段，支持 Markdown；段与段之间空一行", LIMITS.body),
  date: str("日期 YYYY-MM-DD，不填是今天"),
  latin: str("英文小注，一句短的英文", LIMITS.latin),
  aside: str("页眉小字，比如「周一，忙而有序」", LIMITS.aside),
  stamp: str("印章，一个汉字，比如「记」", LIMITS.stamp),
  note: str("页边便签，一句话", LIMITS.note),
  mood: { type: "string", enum: ["mug", "sleep", "none"], description: "小咖：mug 醒着 / sleep 睡着 / none 不出场" },
  stickers: {
    type: "array", items: { type: "string", enum: Object.keys(STICKER_LABELS) }, maxItems: 2,
    description: `插画 0–2 个，可选：${stickerList}`,
  },
  place: str("地点，不知道就留空，不要编造", LIMITS.place),
  weather: str("那天的天气，不知道就留空，不要编造", LIMITS.weather),
  quote: str("页脚引文", LIMITS.quote),
  quoteSrc: str("引文出处", LIMITS.quoteSrc),
  status: { type: "string", enum: ["published", "draft"], description: "published 直接发布（默认）/ draft 先存草稿" },
};
const idField = { id: str("这一页的 id（list_entries / create_entry 给的）") };

const TOOLS = [
  {
    name: "list_entries",
    description: "列出手帐的页（新的在前），只给摘要不含正文。写新页之前先用它看看那天是不是已经有一页。",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["all", "draft", "published"], description: "all 全部（默认）/ draft 只看草稿 / published 只看已发布" },
        limit: { type: "integer", minimum: 1, maximum: 100, description: "最多几页，默认 20" },
      },
    },
  },
  {
    name: "get_entry",
    description: "读一页的全部字段（含正文）。",
    inputSchema: { type: "object", properties: idField, required: ["id"] },
  },
  {
    name: "create_entry",
    description: "写一页新的：默认直接发布（status: \"published\"），也可以先存草稿（status: \"draft\"）。返回这一页的 id 和链接。",
    inputSchema: { type: "object", properties: pageFields, required: ["title"] },
  },
  {
    name: "update_entry",
    description: "改一页：只传要改的字段，其余保持原样（照片不动，也不能在这里改）。",
    inputSchema: { type: "object", properties: { ...idField, ...pageFields }, required: ["id"] },
  },
  {
    name: "publish_entry",
    description: "把一页草稿发布出去。返回它的链接。",
    inputSchema: { type: "object", properties: idField, required: ["id"] },
  },
  {
    name: "unpublish_entry",
    description: "把一页已发布的改回草稿（主页上就看不到了）。",
    inputSchema: { type: "object", properties: idField, required: ["id"] },
  },
  {
    name: "delete_entry",
    description: "删掉一页（连它的照片和分享卡一起），删了就找不回来。",
    inputSchema: { type: "object", properties: idField, required: ["id"] },
  },
];

/* a tool's answer: the words for the model, and the same thing as data for a client that reads it that way.
   A tool that couldn't do it says so in its answer (isError), not as a protocol error. */
const toolOk = (value: unknown) => ({
  content: [{ type: "text", text: JSON.stringify(value) }],
  structuredContent: (Array.isArray(value) ? { entries: value } : value) as Record<string, unknown>,
});
const toolErr = (message: string) => ({ content: [{ type: "text", text: message }], isError: true });

const pageUrl = (c: C, id: string) => `${new URL(c.req.url).origin}/p/${id}`;
const readRow = (c: C, id: string) => c.env.DB.prepare("SELECT * FROM entries WHERE id=?").bind(id).first();
const withUrl = (c: C, e: Entry) => ({ ...e, url: pageUrl(c, e.id) });

type Args = Record<string, unknown>;
const argId = (args: Args) => (typeof args.id === "string" ? args.id : "");

/* the page as cleanEntry wants it: what was given, over what is already there (a new page: over nothing) */
function pageInput(c: C, args: Args, old?: Entry): Record<string, unknown> {
  const given = (k: string, was: unknown) => (k in args ? args[k] : was);
  return {
    date: given("date", old?.date ?? localDay(c.env.TIMEZONE || "Asia/Shanghai").date),
    title: given("title", old?.title), body: given("body", old?.body ?? ""),
    latin: given("latin", old?.latin ?? ""), aside: given("aside", old?.aside ?? ""),
    stamp: given("stamp", old?.stamp ?? ""), note: given("note", old?.note ?? ""),
    mood: given("mood", old?.mood ?? "mug"), stickers: given("stickers", old?.stickers ?? []),
    place: given("place", old?.place ?? ""), weather: given("weather", old?.weather ?? ""),
    quote: given("quote", old?.quote ?? ""), quoteSrc: given("quoteSrc", old?.quoteSrc ?? ""),
    // what MCP doesn't write, kept as it is: the photos, the coordinates, the page's own font
    photos: old?.photos ?? [], geo: old?.geo ?? "", font: old?.font ?? "",
    status: given("status", old?.status ?? "published"),
  };
}

/* one write, the admin's SQL (admin-entries.ts) with the columns a migration may not have added yet (writeEntry) */
async function insertPage(c: C, e: EntryInput, id: string, now: number) {
  await writeEntry((cols) => c.env.DB.prepare(
    `INSERT INTO entries (id,date,title,latin,stamp,aside,body,note,mood,quote,quote_src,photo_key,photo_cap,stickers,status,created_at,updated_at${cols.map((k) => "," + k).join("")})
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?${",?".repeat(cols.length)})`,
  ).bind(id, e.date, e.title, e.latin, e.stamp, e.aside, e.body, e.note, e.mood, e.quote, e.quoteSrc, ...photoCols(e.photos),
    e.stickers.join(","), e.status || "published", now, now, ...cols.map((k) => e[k as keyof EntryInput] as string)), e);
}
async function updatePage(c: C, e: EntryInput, id: string) {
  await writeEntry((cols) => c.env.DB.prepare(
    `UPDATE entries SET date=?,title=?,latin=?,stamp=?,aside=?,body=?,note=?,mood=?,quote=?,quote_src=?,photo_key=?,photo_cap=?,stickers=?,status=?,updated_at=?${cols.map((k) => "," + k + "=?").join("")} WHERE id=?`,
  ).bind(e.date, e.title, e.latin, e.stamp, e.aside, e.body, e.note, e.mood, e.quote, e.quoteSrc, ...photoCols(e.photos),
    e.stickers.join(","), e.status || "published", Date.now(), ...cols.map((k) => e[k as keyof EntryInput] as string), id), e);
}

async function callTool(c: C, name: string, args: Args) {
  switch (name) {
    case "list_entries": {
      const status = args.status === "draft" || args.status === "published" ? args.status : "";
      const limit = Math.min(100, Math.max(1, Math.floor(Number(args.limit)) || 20));
      const { results } = await c.env.DB.prepare(
        `SELECT * FROM entries${status ? " WHERE status=?" : ""} ORDER BY date DESC, created_at DESC, rowid DESC LIMIT ?`,
      ).bind(...(status ? [status, limit] : [limit])).all();
      return toolOk(results.map((r) => {
        const e = rowToEntry(r);
        return { id: e.id, date: e.date, title: e.title, status: e.status, aside: e.aside, stamp: e.stamp, mood: e.mood, stickers: e.stickers, updatedAt: e.updatedAt };
      }));
    }
    case "get_entry": {
      const row = argId(args) ? await readRow(c, argId(args)) : null;
      return row ? toolOk(withUrl(c, rowToEntry(row))) : toolErr("这一页不存在");
    }
    case "create_entry": {
      const parsed = cleanEntry(pageInput(c, args));
      if (!parsed.ok) return toolErr(parsed.error);
      const e = parsed.value, id = crypto.randomUUID(), now = Date.now();
      try { await insertPage(c, e, id, now); }
      catch (err) { if (err instanceof HttpError) return toolErr(err.message); throw err; }
      await bumpVersion(c.env);
      return toolOk({ id, date: e.date, title: e.title, status: e.status || "published", url: pageUrl(c, id) });
    }
    case "update_entry": {
      const row = argId(args) ? await readRow(c, argId(args)) : null;
      if (!row) return toolErr("这一页不存在");
      const old = rowToEntry(row), parsed = cleanEntry(pageInput(c, args, old));
      if (!parsed.ok) return toolErr(parsed.error);
      try { await updatePage(c, parsed.value, old.id); }
      catch (err) { if (err instanceof HttpError) return toolErr(err.message); throw err; }
      await bumpVersion(c.env);
      return toolOk(withUrl(c, rowToEntry((await readRow(c, old.id))!)));
    }
    case "publish_entry":
    case "unpublish_entry": {
      const row = argId(args) ? await readRow(c, argId(args)) : null;
      if (!row) return toolErr("这一页不存在");
      const status = name === "publish_entry" ? "published" : "draft";
      await c.env.DB.prepare("UPDATE entries SET status=?, updated_at=? WHERE id=?").bind(status, Date.now(), argId(args)).run();
      await bumpVersion(c.env);
      const e = rowToEntry(row);
      return toolOk({ id: e.id, date: e.date, title: e.title, status, url: pageUrl(c, e.id) });
    }
    case "delete_entry": {
      const row = argId(args) ? await readRow(c, argId(args)) : null;
      if (!row) return toolErr("这一页不存在");
      const e = rowToEntry(row);
      await c.env.DB.prepare("DELETE FROM entries WHERE id=?").bind(e.id).run();
      await c.env.DB.prepare("DELETE FROM locks WHERE scope=?").bind(e.id).run().catch(() => {});
      await bumpVersion(c.env);
      // its photos and share card are used nowhere else (the admin's delete does the same)
      const gone = [...photoKeys(e.photos.map((p) => p.key).join(",")), CARD_KEY(e.id)];
      if (c.env.PHOTOS) {
        try { c.executionCtx.waitUntil(c.env.PHOTOS.delete(gone)); }
        catch { await c.env.PHOTOS.delete(gone).catch(() => {}); }   // no execution context (the tests): do it here
      }
      return toolOk({ ok: true, id: e.id, title: e.title });
    }
    default:
      return null;   // no such tool: a protocol error, said by the caller
  }
}

/* ---------------- the endpoint ---------------- */

const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

/** why this caller may not use MCP, or "" when it may. Local dev (DEV_BYPASS_AUTH) is let in, as the admin is. */
async function authRefusal(c: C): Promise<string> {
  if (c.env.DEV_BYPASS_AUTH === "1" && isLocal(c)) return "";
  const token = await currentMcpToken(c.env);
  if (!token) return "还没有 MCP 令牌：去后台「手帐设置 → 接入服务 → MCP」生成一个，再把客户端配置里的令牌填上";
  const given = /^Bearer\s+(.+)$/i.exec(c.req.header("authorization") || "")?.[1]?.trim() || "";
  return given && sameText(given, token) ? "" : "MCP 令牌不对：去后台「手帐设置 → 接入服务 → MCP」重新生成，并更新客户端配置";
}

pub.get("/api/mcp", (c) => c.json({ error: "MCP 在这里只收 POST（无状态，不开 SSE 流）" }, 405));

pub.post("/api/mcp", async (c) => {
  const refusal = await authRefusal(c);
  if (refusal) return c.json(rpcError(null, -32001, refusal), 401);
  let req: unknown;
  try { req = JSON.parse(await c.req.text()); }
  catch { return c.json(rpcError(null, -32700, "请求体不是 JSON"), 400); }
  if (Array.isArray(req)) return c.json(rpcError(null, -32600, "不支持批量请求：一次发一个"), 400);
  const { id, method, params } = (req && typeof req === "object" ? req : {}) as { id?: unknown; method?: unknown; params?: Args };
  if (typeof method !== "string") return c.json(rpcError(id, -32600, "请求里没有 method"), 400);
  if (method.startsWith("notifications/")) return c.body(null, 202);
  const answer = (result: unknown) => c.json({ jsonrpc: "2.0", id: id ?? null, result });
  switch (method) {
    case "initialize":
      return answer({
        protocolVersion: typeof params?.protocolVersion === "string" ? params.protocolVersion : "2025-03-26",
        capabilities: { tools: {} },
        serverInfo: { name: "techo", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    case "ping":
      return answer({});
    case "tools/list":
      return answer({ tools: TOOLS });
    case "tools/call": {
      const name = typeof params?.name === "string" ? params.name : "";
      const args = (params?.arguments && typeof params.arguments === "object" ? params.arguments : {}) as Args;
      const result = await callTool(c, name, args);
      return result ? answer(result) : c.json(rpcError(id, -32602, `没有这个工具：${name || "（没给名字）"}`));
    }
    default:
      return c.json(rpcError(id, -32601, `不支持的方法：${method}`));
  }
});

/* ---------------- the token, in the admin ----------------
   Generated here, shown once in full, and never sent back again (only whether there is one, where it's from,
   and its last 4 characters — the AI key's way, env.ts mcpTokenStatus). Generating a new one retires the old
   at once; deleting the row revokes it (back to the MCP_TOKEN Worker secret, if there is one). */
admin.get("/api/admin/mcp/token", async (c) => {
  c.header("Cache-Control", "no-store");
  return c.json(await mcpTokenStatus(c.env));
});
admin.post("/api/admin/mcp/token", async (c) => {
  const token = "techo_mcp_" + b64url(crypto.getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer);
  await c.env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(MCP_TOKEN_ROW, token).run();
  c.header("Cache-Control", "no-store");
  return c.json({ token, ...(await mcpTokenStatus(c.env)) });
});
admin.delete("/api/admin/mcp/token", async (c) => {
  await c.env.DB.prepare("DELETE FROM settings WHERE key=?").bind(MCP_TOKEN_ROW).run();
  return c.json(await mcpTokenStatus(c.env));
});
