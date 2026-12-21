# admin.js 的源码（分片）

后台脚本是一个 IIFE，状态（`entries`、`draft`、`sel`……）全文件共享，所以这里的
`01-*.js` … `08-*.js` 不是独立模块，而是同一个文件按分节切开的片段：
`python3 src-build/build.py` 按文件名顺序把它们拼回 `public/assets/admin.js`。

- 改后台改这里，不要直接改 `public/assets/admin.js`（会被 build 覆盖）。
- 新增片段用两位数字前缀保持顺序；片段之间可以自由引用彼此的函数和变量，
  就像它们还写在同一个文件里一样（本来就是）。
- `render.js` 同理，见 `../render/README.md`。
