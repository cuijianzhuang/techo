import { Hono } from "hono";
import { isLocal } from "./auth";
import { bumpVersion } from "./cache";
import { b64url, sameText } from "./crypto";
import {
  HttpError, LIMITS, MAX_PHOTO, STICKER_LABELS, cleanEntry, isScheduled, journalToday, photoCols, photoDay, photoKeyFor,
  rowToEntry, writeEntry, type Entry, type EntryInput,
} from "./entries";
import { type C, type HonoEnv, MCP_TOKEN_ROW, localDay, mcpTokenStatus, currentMcpToken } from "./env";
import { deleteObjects, exportData, restoreTrash, softDeleteEntry } from "./data";
import { addJot, deleteJot, listJots } from "./drafts";
import { deleteOrphanPhotos, orphanPhotos } from "./photos";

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
  "写之前可以先 list_entries 看看那天是不是已经有一页，避免重复；改一页用 update_entry，只传要改的字段。delete_entry 是把一页移到回收站（照片和锁都留着），删错了用 restore_entry 按原 id 恢复；export_entries 把全部页、随手记和设置导出成一份 JSON 备份（不带任何密钥令牌，照片只给 key 和路径）。",
  "定时发布：date 写未来的日子、status 用 published，就是定时页——到那天之前读者看不到（主页、分享链接、RSS 都没有），到了那天自己出现，不用再点发布；返回里会带 scheduled 和 publishDate。list_entries 里定时页也带 scheduled: true。",
  "随手记：白天主人说一句就用 add_jot 记下（一条最多 1000 字，可以带 #laptop 这样的插画标签，晚上写页时会参考），每晚会把当天的随手记写成一页草稿；list_jots 看最近记的，delete_jot 删一条（随手记不进回收站，删了就没了）。",
  "清理孤儿照片：upload_photo 传了却没挂上页的图会留在图库里。cleanup_orphan_photos 默认 dryRun 只报数量、大小和 key 列表，主人确认后再 dryRun: false 真删；被页、回收站或封面引用的图不会被删。",
  "",
  "配插画（主人让你配图、或这一页值得配图时）：先按下面的风格生成一张贴合文章主题的插画，再 upload_photo 上传（data 是图片的 base64），拿到 key 后在 create_entry 的 photos: [{key, cap}] 里带上图注（30 字以内）一键发布；给已有页补图就 update_entry 传 photos（整表替换，传空数组是去掉全部照片，不传则保留）。一页最多 3 张，通常一张就够。",
  "本站风格 DNA（每套都带，不可改）：墨色手绘线条（#2a2724，圆头、略带手抖感）+ 平涂色块；固定色板——印章红 #d9573b、青灰 #6a98a3 / 深青 #3f6f7c、奶油黄 #f2e3b0、牛皮纸 #e4d2a3、橄榄绿 #8a9a2b、粉 #f3a08a、灰 #9aa7aa；奶油纸面（#fffdf6 一带）、大面积留白、横版、无文字。这正是站内插画贴纸和红印章的画法，生成图贴进页面才不跳戏。把模板里的 {主题} 换成这一页的一句话场景（具体物件 + 动作 + 时间/天气），其余原样发送：",
  "1. 涂鸦贴纸（默认款，一切日常，和页上的插画贴纸同一种画法）：「一幅手帐涂鸦插画，横版构图：{主题}。墨色手绘线条勾勒（线条圆润、略带手抖），平涂色块上色，只用这组颜色：印章红、青灰、奶油黄、牛皮纸色、橄榄绿、淡粉；奶油色纸面背景，大面积留白，造型圆润可爱、像手帐贴纸放大成一幅画。画面里不要出现任何文字、字母或数字。」",
  "2. 水彩手帐（居家、夜里、情绪柔软的日子）：「一幅手帐日记插画，横版构图：{主题}。水彩手绘，细腻墨线打底，颜色只用印章红、青灰、奶油黄、牛皮纸色、橄榄绿这一组，奶油色纸面背景，大面积留白，像日本手帐杂志里的插图。画面里不要出现任何文字、字母或数字。」",
  "3. 钢笔淡彩（出门、旅行、建筑、探店）：「一幅旅行速写，横版构图：{主题}。钢笔墨线速写，线条松动有手感，只在屋顶、遮阳棚、衣服、招牌色块上点淡彩，颜色限于印章红、青灰、奶油黄、橄榄绿，其余留奶油纸面本色，四周大留白，像旅行手帐里现场画的一页。招牌只画色块，画面里不要出现任何文字、字母或数字。」",
  "4. 彩铅蜡笔（美食、咖啡、桌面小物、植物、猫）：「一幅彩铅手绘插画，横版构图：{主题}。彩色铅笔的排线和纸纹质感，边缘柔和，颜色限于印章红、青灰、奶油黄、牛皮纸色、橄榄绿、淡粉，奶油色纸面背景，主体居中偏下、四周大留白，像手帐里随手画的小画。画面里不要出现任何文字、字母或数字。」",
  "5. 票根印章拼贴（车票机票、纪念日、项目上线、值得盖章的日子）：「一幅手帐拼贴插画，横版构图：{主题}。画面由牛皮纸票根、邮票齿孔边、圆角标签和一枚印章红的圆形印记拼贴而成，墨色手绘线条勾勒小物件，平涂色块，颜色限于印章红、青灰、奶油黄、牛皮纸色，奶油纸面背景，大面积留白。票根和标签上只画线条和色块，画面里不要出现任何文字、字母或数字。」",
  "6. 夜色青灰（深夜、睡前、mood=sleep 的页）：「一幅夜色手帐插画，横版构图：{主题}。深青灰色（#3f6f7c 一带）铺满夜色背景，奶油黄的月亮和暖黄灯光是仅有的亮色，点缀一点印章红，墨色手绘线条、平涂色块，造型圆润简单，画面安静、四周留暗部空白。画面里不要出现任何文字、字母或数字。」",
  "选风格的口径：默认 1 号涂鸦贴纸，和站内贴纸完全同源，整本最统一，2 号是它的水彩版；主题写具体场景、贴合文章主题，别写抽象概念（「发版成功」→「深夜书桌，电脑亮着，小猫在旁边睡」）；人物背影/侧影/不露正脸，小咖（牛皮纸色的猫）可常驻；生成后检查乱码文字、畸变、主体贴边、颜色跑出色板——有就重抽，别凑合贴。",
].join("\n");

const stickerList = Object.entries(STICKER_LABELS).map(([k, v]) => `${k}（${v}）`).join("、");
const str = (description: string, max?: number) => ({ type: "string", description, ...(max ? { maxLength: max } : {}) });
/* the fields a page is written with, shared by create_entry and update_entry */
const pageFields = {
  title: str(`标题，8 个字以内最好看（最多 ${LIMITS.title} 字）`, LIMITS.title),
  body: str("正文，第一人称、平实，150–250 字、2–3 段，支持 Markdown；段与段之间空一行", LIMITS.body),
  date: str("日期 YYYY-MM-DD，不填是今天；写未来的日子 + published 就是定时发布，到那天读者才看得到"),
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
  status: { type: "string", enum: ["published", "draft"], description: "published 直接发布（默认；日期在未来就是定时发布）/ draft 先存草稿" },
  photos: {
    type: "array", maxItems: 3,
    items: {
      type: "object",
      properties: {
        key: str("照片的 key（upload_photo 给的）"),
        cap: str("图注，30 字以内", LIMITS.photoCap),
      },
      required: ["key"],
    },
    description: "这一页的照片/插画，最多 3 张：先 upload_photo 拿到 key，再在这里带上。create 不传就没有图；update 不传保留旧照片，传了（含空数组）整表替换",
  },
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
    name: "upload_photo",
    description: "上传一张照片/插画到手帐的图库：先生成插画（风格口径见连接时的 instructions），把图片 base64 传上来，拿到 key 后在 create_entry / update_entry 的 photos: [{key, cap}] 里带上图注（30 字以内）一键带图发布。只支持 JPEG / PNG / WebP / GIF，最大 10MB，类型按文件头识别。推荐长边 1600px 以内的 WebP（插画几百 KB 就够）；超过 2MB 会收下但会在返回里提醒压缩。",
    inputSchema: {
      type: "object",
      properties: {
        data: str("图片的 base64（可以带 data:image/png;base64, 这样的前缀）"),
        date: str("这一页的日期 YYYY-MM-DD，决定照片存在哪个日期文件夹，不填是今天"),
      },
      required: ["data"],
    },
  },
  {
    name: "create_entry",
    description: "写一页新的：默认直接发布（status: \"published\"），也可以先存草稿（status: \"draft\"）；日期写未来的日子就是定时发布，到那天自己出现（返回带 scheduled 和 publishDate）。带图先 upload_photo，再把 key 放进 photos。返回这一页的 id 和链接。",
    inputSchema: { type: "object", properties: pageFields, required: ["title"] },
  },
  {
    name: "update_entry",
    description: "改一页：只传要改的字段，其余保持原样。photos 不传保留旧照片，传了（含空数组）整表替换，被换掉的旧照片文件会删掉。",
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
    description: "把一页移到回收站：主页上看不到了，但整页连同照片、分享卡和锁都留着，restore_entry 能原样恢复。彻底删除只能在后台的回收站里做。",
    inputSchema: { type: "object", properties: idField, required: ["id"] },
  },
  {
    name: "restore_entry",
    description: "把回收站里的一页恢复回来（按它原来的 id，链接不变）。手帐里已经有一页是这个 id 时会报错，回收站里那份留着不动。",
    inputSchema: { type: "object", properties: idField, required: ["id"] },
  },
  {
    name: "add_jot",
    description: "记一条随手记：白天的一句话，晚上会被写进当天的草稿页。可以带 #laptop 这样的插画标签（# 后面是插画名），写页时参考。一条最多 1000 字。",
    inputSchema: { type: "object", properties: { text: str("随手记的一句话", 1000) }, required: ["text"] },
  },
  {
    name: "list_jots",
    description: "列出最近的随手记（新的在前），含是否已经被写进某一页（usedIn）。",
    inputSchema: {
      type: "object",
      properties: { limit: { type: "integer", minimum: 1, maximum: 200, description: "最多几条，默认 20" } },
    },
  },
  {
    name: "delete_jot",
    description: "删一条随手记。随手记不进回收站，删了就没了——主人确认要删再删。",
    inputSchema: { type: "object", properties: { id: str("随手记的 id（add_jot / list_jots 给的）") }, required: ["id"] },
  },
  {
    name: "cleanup_orphan_photos",
    description: "清理图库里没人用的照片（传了却没挂上页的插画等）：被页（含草稿、定时页）、回收站或封面引用的不会动。默认 dryRun: true 只报数量、总大小和 key 列表；主人确认后再 dryRun: false 真删，删之前会再复核一遍，刚挂上页的图会被留下并说明。",
    inputSchema: {
      type: "object",
      properties: { dryRun: { type: "boolean", description: "true 只预览不删（默认）/ false 真删" } },
    },
  },
  {
    name: "export_entries",
    description: "导出整本手帐做备份：一份 JSON，含全部页（草稿也在）、全部随手记和手帐设置；不带任何密钥和令牌，照片只给 key 和 /img/ 路径（文件本体在 R2 里，按 key 对照）。体积可能不小，主人让你备份时才用。",
    inputSchema: { type: "object", properties: {} },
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
/** a scheduled page says so, and when it will appear */
const scheduledNote = (c: C, e: { date: string; status: string }) =>
  isScheduled(e, journalToday(c.env)) ? { scheduled: true, publishDate: e.date } : {};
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
    // photos only when given: update without the key keeps the page's, an empty array takes them all off
    photos: given("photos", old?.photos ?? []),
    // what MCP doesn't write, kept as it is: the coordinates, the page's own font
    geo: old?.geo ?? "", font: old?.font ?? "",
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

/* an uploaded picture, known by its first bytes — the client's word for what it is (a data: prefix, a
   content type) is never trusted, only the magic is */
const IMAGE_MAGIC: { ext: string; type: string; at: [number, number[]][] }[] = [
  { ext: "jpg", type: "image/jpeg", at: [[0, [0xff, 0xd8, 0xff]]] },
  { ext: "png", type: "image/png", at: [[0, [0x89, 0x50, 0x4e, 0x47]]] },
  { ext: "webp", type: "image/webp", at: [[0, [0x52, 0x49, 0x46, 0x46]], [8, [0x57, 0x45, 0x42, 0x50]]] },   // RIFF....WEBP
  { ext: "gif", type: "image/gif", at: [[0, [0x47, 0x49, 0x46, 0x38]]] },                                   // GIF8
];
function sniffImage(bytes: Uint8Array) {
  return IMAGE_MAGIC.find((m) => m.at.every(([off, magic]) => magic.every((b, i) => bytes[off + i] === b)));
}
/** base64 (with or without a data: prefix) to bytes, or null when it isn't base64 at all */
function decodeBase64(data: unknown): Uint8Array | null {
  if (typeof data !== "string") return null;
  const b64 = data.replace(/^data:[^;,]*;base64,/i, "").replace(/\s+/g, "");
  if (!b64 || b64.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  try {
    const bin = atob(b64);
    return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  } catch { return null; }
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
        return { id: e.id, date: e.date, title: e.title, status: e.status, ...scheduledNote(c, e), aside: e.aside, stamp: e.stamp, mood: e.mood, stickers: e.stickers, updatedAt: e.updatedAt };
      }));
    }
    case "get_entry": {
      const row = argId(args) ? await readRow(c, argId(args)) : null;
      return row ? toolOk(withUrl(c, rowToEntry(row))) : toolErr("这一页不存在");
    }
    case "upload_photo": {
      if (typeof args.data === "string" && args.data.length > Math.ceil(MAX_PHOTO / 3) * 4 + 64)
        return toolErr("图片超过 10MB");
      const bytes = decodeBase64(args.data);
      if (!bytes) return toolErr("data 不是有效的 base64：把图片文件编码成 base64 再传（可以带 data:image/png;base64, 前缀）");
      if (!bytes.length) return toolErr("空文件");
      if (bytes.length > MAX_PHOTO) return toolErr("图片超过 10MB");
      const kind = sniffImage(bytes);
      if (!kind) return toolErr("只支持 JPEG / PNG / WebP / GIF 图片");
      if (!c.env.PHOTOS) return toolErr("图库（R2）没有配置，传不了图");
      // filed under the day of the page it is for, else today (the admin upload's way)
      const key = photoKeyFor(photoDay(typeof args.date === "string" ? args.date : undefined, c.env.TIMEZONE), kind.ext);
      await c.env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: kind.type } });
      // the Worker doesn't transcode: a big picture is taken as it is, with a nudge to shrink the next one
      const warning = bytes.length > 2 * 1024 * 1024
        ? "这张图超过 2MB，已经收下了；下次建议先压到长边 1600px 以内的 WebP，翻页会快很多" : undefined;
      return toolOk({ key, url: `/img/${key}`, bytes: bytes.length, ...(warning ? { warning } : {}) });
    }
    case "create_entry": {
      const parsed = cleanEntry(pageInput(c, args));
      if (!parsed.ok) return toolErr(parsed.error);
      const e = parsed.value, id = crypto.randomUUID(), now = Date.now();
      try { await insertPage(c, e, id, now); }
      catch (err) { if (err instanceof HttpError) return toolErr(err.message); throw err; }
      await bumpVersion(c.env);
      const status = e.status || "published";
      return toolOk({ id, date: e.date, title: e.title, status, ...scheduledNote(c, { date: e.date, status }), url: pageUrl(c, id) });
    }
    case "update_entry": {
      const row = argId(args) ? await readRow(c, argId(args)) : null;
      if (!row) return toolErr("这一页不存在");
      const old = rowToEntry(row), parsed = cleanEntry(pageInput(c, args, old));
      if (!parsed.ok) return toolErr(parsed.error);
      try { await updatePage(c, parsed.value, old.id); }
      catch (err) { if (err instanceof HttpError) return toolErr(err.message); throw err; }
      await bumpVersion(c.env);
      // photos taken off the page aren't used anywhere else (the admin's PUT does the same)
      if ("photos" in args) {
        const keep = new Set(parsed.value.photos.map((p) => p.key));
        await deleteObjects(c, old.photos.map((p) => p.key).filter((k) => !keep.has(k)));
      }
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
      return toolOk({ id: e.id, date: e.date, title: e.title, status, ...scheduledNote(c, { date: e.date, status }), url: pageUrl(c, e.id) });
    }
    case "delete_entry": {
      // soft (data.ts): the page, its photos, card and lock wait in the trash until restored or emptied
      const e = argId(args) ? await softDeleteEntry(c.env, argId(args)) : null;
      if (!e) return toolErr("这一页不存在");
      return toolOk({ ok: true, id: e.id, title: e.title, trashed: true, note: "已移到回收站，restore_entry 可以原样恢复" });
    }
    case "restore_entry": {
      if (!argId(args)) return toolErr("这一页不存在");
      const r = await restoreTrash(c.env, { entryId: argId(args) });
      return r.ok ? toolOk(withUrl(c, r.entry)) : toolErr(r.error);
    }
    case "add_jot": {
      const r = await addJot(c.env, args.text);
      return r.ok ? toolOk(r.jot) : toolErr(r.error);
    }
    case "list_jots":
      return toolOk({ jots: await listJots(c.env, Math.floor(Number(args.limit)) || 20) });
    case "delete_jot": {
      if (!argId(args) || !(await deleteJot(c.env, argId(args)))) return toolErr("这条随手记不存在");
      return toolOk({ ok: true, id: argId(args) });
    }
    case "cleanup_orphan_photos": {
      const found = await orphanPhotos(c.env);
      if (args.dryRun !== false)
        return toolOk({ dryRun: true, count: found.count, totalBytes: found.totalBytes, orphans: found.orphans });
      const r = await deleteOrphanPhotos(c.env, found.orphans.map((o) => o.key));
      return toolOk({ dryRun: false, deleted: r.deleted.length, deletedKeys: r.deleted, kept: r.kept, totalBytes: found.totalBytes });
    }
    case "export_entries":
      return toolOk(await exportData(c.env));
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
