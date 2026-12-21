<div align="center">

# xxx.log · 手帐主页

一本可以一直写下去的网页手帐：封面默认合上，翻开是一页一页的方格纸。

[![CI](https://img.shields.io/github/actions/workflow/status/cuijianzhuang/techo/deploy.yml?branch=main&label=CI&color=3f6f7c)](https://github.com/cuijianzhuang/techo/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-d9573b)](LICENSE)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-3f6f7c?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![MCP](https://img.shields.io/badge/MCP-一键发文章-d9573b)](docs/guide.md#mcp让-ai-发文章)

<img src="docs/images/book.png" alt="翻开的手帐：左边是扉页，右边是漫画格的一天" width="880">

<sub>翻开的样子：字和插画一笔一笔写出来，小咖在旁边看着。</sub>

</div>

开头几页是手工排好的示例，之后是在后台写的日记。翻到一页时，字和插画一笔一笔写出来。每晚 AI 会把当天的随手记写成一页草稿，第二天看过再发布。

跑在 Cloudflare Workers 上：页面是静态文件，日记存在 D1，照片存在 R2，后台用 GitHub 登录。

## 目录

- [特点](#特点)
- [快速开始](#快速开始)
- [部署](#部署)
- [文档](#文档)
- [技术栈](#技术栈)
- [友链](#友链)
- [许可证](#许可证)

## 特点

- **翻书**：立体的书（three.js）和平面翻页（手机默认）两种，拖页角翻页，有翻页声，纸页会随系统变成夜间版。
- **写**：Markdown 正文，后台有工具栏和实时预览；每页最多 3 张照片、手绘小插画、印章、便签；照片自带的拍摄时间和位置会自动填；可以从 NeoDB 一键填书、影视、音乐卡片，贴网易云歌曲。
- **随手记和 AI**：白天记一句，晚上自动写成一页草稿，第二天看过再发布；「✨ AI 补全」补上标题、小注、印章和插画（Claude，或任何兼容的接口）。
- **MCP**：手帐自己是一个 MCP 服务，Claude Code、Codex 或任何 MCP 客户端凭一个令牌就能一键写一页并发布（还能按主题生成插画、带图一起发），也可以列出、修改已有的页、记随手记、把删掉的页从回收站恢复、清理未引用照片、把整本导出备份。
- **定时发布与 RSS**：日期选在未来就是定时发布，到那天自己出现，之前读者完全看不到；`/rss.xml` 可订阅（只收已发布、没上锁、已到日期的页），`/sitemap.xml` 给搜索引擎。
- **备份与回收站**：一键导出整本手帐（全部页、随手记、设置，不带密钥；照片记 key）；删掉的页先进回收站，照片和锁都留着，能原样恢复，彻底删除才连照片一起删。
- **找**：时间线、书架、票夹、账本、足迹地图，都是从日记里长出来的；每一页有自己的分享链接和分享卡片。
- **上锁**：整本、某一天或单独一页都可以设口令。

完整的功能和用法见 [使用说明](docs/guide.md)。

## 快速开始

```bash
npm install
cp .dev.vars.example .dev.vars     # 本地跳过登录（只对 localhost 生效）
npm run db:init:local              # 本地 D1 建表
npm run dev                        # http://localhost:8787 ，后台 http://localhost:8787/admin/
```

提交前跑一下 CI 会检查的几项：

```bash
npm run typecheck
npm test
python3 src-build/build.py && npm run build:3d && git diff --exit-code -- public
```

## 部署

部署到 Cloudflare（D1 数据库、R2 照片桶、GitHub Actions、GitHub 登录、绑域名），以及 fork 到新账号要改什么、升级旧数据库，都在 [部署](docs/deploy.md) 里一步步写好了。push 到 `main` 就会自动检查并部署，合并请求只跑检查。

## 文档

| 文档 | 内容 |
|---|---|
| [部署](docs/deploy.md) | 部署到 Cloudflare：数据库和桶、GitHub Actions、GitHub 登录、域名；fork 到新账号要改什么；升级旧数据库 |
| [使用说明](docs/guide.md) | 功能一览、怎么写一页、手帐设置、随手记和 AI、MCP 发文章、照片在 R2 里的位置 |
| [开发文档](docs/development.md) | 项目结构、本地开发、怎么改页面、缓存、数据库、安全、接口 |

## 技术栈

| 层 | 用的是 |
|---|---|
| 页面 | 原生 HTML / CSS / JS；立体的书用 [three.js](https://threejs.org)（esbuild 打包进 `public/assets/book3d.js`），平面翻页用 StPageFlip（已放在 `public/vendor/`） |
| 托管 | Cloudflare Workers 静态资源（`public/`） |
| API | Worker + [Hono](https://hono.dev)（`src/`，入口 `src/index.ts`）；MCP 服务也在里面（`src/mcp.ts`） |
| 数据 | D1：`techo-db`（日记页、随手记、手帐设置、口令） |
| 照片 | R2：`techo-photos`，经 `/img/...` 读取；照片按日期放进文件夹 `p/年/月/日/<uuid>.jpg`（见[使用说明](docs/guide.md#照片在-r2-里的位置)）；分享卡片也在这里（`cards/<id>.jpg`） |
| 地图 | [Mapbox](https://www.mapbox.com)（可选）：GL JS 从 Mapbox 的 CDN 加载，页上的小地图用 Static Images API，地名用 Geocoding v6 |
| 后台登录 | GitHub 登录（OAuth App），只放行 `ADMIN_GITHUB_LOGIN` 这一个账号 → 签名的 HttpOnly Cookie，30 天有效 |
| 部署 | GitHub Actions：push 到 `main` → 类型检查 → 测试 → 检查生成文件 → `wrangler deploy` |
| AI | `src/compose.ts`：默认 Claude API 的 `claude-opus-5`（Anthropic SDK）；也可以在后台改成任何 Anthropic 兼容或 OpenAI 兼容（`/chat/completions`）的接口和模型 |

## 友链

- [LINUX DO](https://linux.do/)

## 许可证

[MIT](LICENSE)。StPageFlip 和 three.js 同为 MIT（StPageFlip 的许可见 `public/vendor/page-flip.LICENSE.txt`，three.js 的许可在打包后的 `book3d.js` 末尾）。欢迎提 Issue 和 PR。
