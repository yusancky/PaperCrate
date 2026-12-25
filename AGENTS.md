# PaperCrate

静态站点，入口 `index.html`，部署本目录（不含 `.workbuddy`）到 Netlify。

```
├── index.html                 页面骨架、样式、工具栏、导入弹窗、富文本 + KaTeX 公式渲染（richTeX / renderTeXIn / renderAllTeX）
├── README.md                  使用说明、数据与密钥、安全与来源、部署
├── NOTICE.md                  第三方资源与版权声明（英文）
├── papercrate-exam-json/      试卷 JSON 转换 Skill（规范与校验脚本）
│   ├── SKILL.md               字段、文本与图片写法、样例
│   └── scripts/validate.js    JSON 结构与转义校验
├── exams/
│   ├── manifest.json          内置试卷清单：[{id,title,file}]
│   ├── exam-app.js            读取 manifest 与试卷 JSON、渲染 tabs/panels/题目、展开/磨砂/全部显示/导入与 IndexedDB 持久化
│   └── *.json                 按清单放入的试卷 JSON，图片以 base64 data URI 内嵌
└── ai-assistant/
    ├── app.js                 AI 侧栏 UI（模型配置列表、对话历史）；暴露 window.AIApp.registerQuestions / decorateArticle 挂载「选入 AI」
    ├── context.js             题目上下文快照（仅题面 + 答案，图片按图片块传入）
    ├── providers.js           8 预设 + 从空白开始，OpenAI 兼容 / Anthropic 原生 / SSE
    ├── storage.js             IndexedDB 会话与 Web Crypto AES-GCM 密钥加密
    ├── markdown.js            安全 Markdown/GFM + KaTeX（output:'html'）
    └── styles.css
```

KaTeX 0.16.11 由 jsDelivr CDN 加载（CSS/JS 失败时自动切换到 Cloudflare cdnjs），渲染使用 `output:'html'`。

加载顺序：`renderAllTeX` 定义 → `katex.min.js`（defer，onload 调用 `renderAllTeX`）→ `providers.js` / `context.js` / `storage.js` / `markdown.js` / `app.js` → `exams/exam-app.js`（由试卷 JSON 通过 `AIApp.registerQuestions` 注入题目）。页面通过 Netlify 提供的 HTTP/HTTPS 打开；试卷由 `exams/manifest.json` 指向的 JSON 与用户导入的 JSON 共同渲染，导入试卷存于浏览器 IndexedDB 数据库 `papercrate_exams_db`（`imports` store，旧 `localStorage.exam_imports_v1` 数据自动迁移）。原有三套试卷 JSON 单独存放于项目外 `../papercrate-exams/`，可通过工具栏导入。

试卷 JSON 字段与转换规范见 `papercrate-exam-json/SKILL.md`。

## 试卷管理

- 添加内置试卷：在 `exams/` 放入 JSON 并在 `exams/manifest.json` 的 `exams` 数组追加 `{id,title,file}`。
- 用户导入：工具栏「导入试卷」打开弹窗，上半区点击或拖入多个 JSON 文件，中部填写链接后点「从链接导入」（目标需允许 CORS），底部「支持导入的文件类型」打开格式说明弹窗；导入后自动追加 tab、挂载到 AI 上下文，导入 tab 上的 `×` 可移除。
