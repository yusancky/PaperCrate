# PaperCrate

PaperCrate 是一个纯静态的试卷浏览与 BYOK（自带密钥）AI 学习助手，可直接部署到 Netlify，无需后端、账号或构建步骤。

Demo：<https://PaperCrate.Netlify.app/>

## 功能特性

- **试卷浏览**：多标签切换、按题展开/收起答案、「显示全部答案」、选择题答案磨砂（悬停查看）。
- **试卷导入**：支持点击或拖入多个 `.json` 文件，也支持粘贴链接导入（目标需允许 CORS）；导入结果保存在浏览器本机，标签上的 `×` 可移除。
- **文本与公式**：题面、答案、解析支持 KaTeX 公式（`$...$`、`$$...$$`、`\(...\)`、`\[...\]`）、粗体/斜体、颜色标记，以及 base64 内嵌图片或图片链接。
- **AI 学习助手**：浏览器直连你配置的模型 API，支持流式输出与停止、对话历史、题目上下文快照；可选中题目提问，也可不选题目直接提问。

## 快速开始

1. **打开站点**：访问 Demo 或自行部署后的地址。页面初次没有内置试卷，需先导入。
2. **导入试卷**：点击工具栏「导入试卷」，在弹窗中选择或拖入 JSON 文件，或粘贴 JSON 链接后点「从链接导入」。弹窗底部「支持导入的文件类型」提供格式速查，导入前请确认来源可信。
3. **浏览与查看答案**：点击题目下的灰色按钮展开参考答案与解析；工具栏可一键展开/隐藏全部答案，或开启「选择题使用磨砂答案」。
4. **配置模型**：点击工具栏「AI Study Assistant」打开侧栏，在右上角「配置」按「选择预设 → 连接信息 → 高级选项」三步添加模型，可填写 Base URL、API Key、Model ID（支持「获取模型列表」）、Temperature、Max Output Tokens 和自定义请求头。
5. **向 AI 提问**：勾选题目右上角「选入 AI」将其作为上下文，在侧栏输入框输入问题；`Enter` 发送，`Shift+Enter` 换行。发送过消息的对话会自动进入「对话历史」，仅新建未提问的对话不会写入历史。

## 试卷 JSON 格式

导入接受单个试卷对象、试卷数组 `[{...}]`，或 `{ "exams": [{...}] }`。最小示例：

```json
{
  "id": "math-2026-01",
  "title": "基础数学练习 1",
  "questions": [
    {
      "id": "math-2026-01-Q1",
      "number": "Q1",
      "title": "选择题",
      "isMultipleChoice": true,
      "questionText": "计算 $2+3$ 的结果是？\nA) $4$\tB) $5$\tC) $6$\tD) $7$",
      "questionImages": [],
      "answerText": "B) 5",
      "answerImages": [],
      "explain": "直接相加：$2+3=5$，因此选 B。"
    }
  ]
}
```

要点：

- `id`、`title`、`questions` 为顶层必填字段；题目 `id` 应全局唯一，省略时按「试卷 id-Q序号」生成。
- `questionImages` / `answerImages` 支持 base64 `data:image/...` URI、http(s) URL、`/` 或相对路径，以及 `{ "src": "..." }` 形式（`src` 亦可用 `url`、`data`）。链接导入时相对路径按链接所在目录解析。
- 富文本支持 `**加粗**` / `__加粗__`、`*斜体*` / `_斜体_`、`[[red]]红色文字[[/]]`；颜色可用 `red`、`orange`、`yellow`、`green`、`blue`、`purple`、`gray`、`black` 或 `#RRGGBB`。HTML 标签会被转义为普通文本。
- JSON 中的 LaTeX 反斜杠必须双写，如 `"$\\frac{1}{2}$"`。

完整字段说明、图片写法与转换核对清单见 [papercrate-exam-json/SKILL.md](papercrate-exam-json/SKILL.md)。生成文件后可运行随附校验脚本：

```bash
node papercrate-exam-json/scripts/validate.js path/to/exam.json
```

支持一次传入多个文件；有语法或结构错误时以非零状态退出。

## AI 助手

### 协议与预设

浏览器直接向所配置的 API 端点发起请求，不经过本项目服务器或代理，支持：

- **OpenAI Chat Completions 兼容协议**：OpenAI ChatGPT、Google Gemini、腾讯混元、千问 AI 平台、DeepSeek、月之暗面 Kimi、小米 MiMO。
- **Anthropic Messages 原生协议**：Anthropic Claude。

也可选择「从空白开始」自行填写任意兼容端点，并可复制、编辑、删除配置及设置默认模型。

### 上下文与对话

- 关联题目以对话创建时的**不可变快照**保存；发给模型的上下文只包含勾选题目的**题面与参考答案**（文本保留 TeX，图片以图片块传入），不包含解析与试卷元信息。
- 切换勾选题目或新建对话会创建新的上下文快照；加载历史对话时不会改动页面上的勾选状态。

## 数据、隐私与安全

- **本地存储**：导入试卷存于 IndexedDB 数据库 `papercrate_exams_db`（`imports` store，旧 `localStorage.exam_imports_v1` 数据自动迁移）；对话、消息、模型配置与密钥存于独立的 `ai_study_assistant_db`。侧栏宽度与题目勾选状态保存在 `localStorage`。
- **密钥保护**：API Key 经 Web Crypto AES-GCM 加密后仅存本机。「删除全部 AI 数据」只清空 AI 对话、消息、模型配置与密钥，不影响已导入试卷。
- **网络请求**：站点为纯静态页面，不含跟踪器、遥测或统计脚本。网络请求仅发生在加载 KaTeX CDN、读取同源 `exams/manifest.json` 与内置试卷、主动点击「从链接导入」、请求所配置的模型 API，以及浏览器加载导入 JSON 中的图片地址。
- **导入风险**：页面不会检查或阻止导入 JSON 中可能的恶意代码或外部图片地址；请只导入自己或可信来源的文件。题面与答案文本会作为上下文发送给你选择的模型服务。
- **渲染安全**：试卷文本按纯文本转义渲染，颜色值仅接受白名单；AI 回复使用安全 Markdown 渲染器，不执行模型输出的 HTML/脚本。

## 目录结构

```text
├── index.html                  页面骨架、样式、工具栏、导入弹窗、富文本 + KaTeX 渲染
├── README.md                   本说明
├── NOTICE.md                   第三方资源与版权声明（英文）
├── AGENTS.md                   项目结构、加载顺序与扩展说明
├── ai-assistant/               AI 侧栏 UI、上下文快照、协议层、加密存储、安全 Markdown、样式
├── exams/
│   ├── manifest.json           内置试卷清单：[{id,title,file}]
│   ├── exam-app.js             试卷加载、渲染、导入与 IndexedDB 持久化
│   └── *.json                  按清单放入的内置试卷 JSON
└── papercrate-exam-json/       试卷 JSON 转换 Skill（规范与校验脚本）
```

内置试卷的添加方式：将 JSON 放入 `exams/`，并在 `exams/manifest.json` 的 `exams` 数组中追加 `{id,title,file}`；详细加载顺序与集成约定见 [AGENTS.md](AGENTS.md)。

## 本地预览与部署

- **本地预览**：需通过 HTTP/HTTPS 打开（页面要 `fetch` 清单文件并使用 IndexedDB，直接双击 `file://` 不可用），例如在本目录运行 `python3 -m http.server 8000` 后访问 <http://localhost:8000/>。
- **部署 Netlify**：直接部署本目录（不含 `.workbuddy`），无需构建命令或环境变量。若自行配置 CSP，需放行 KaTeX CDN 与所用模型 API 域名。

KaTeX 0.16.11 通过 jsDelivr CDN 加载，失败时自动回退到 Cloudflare cdnjs。

## 许可

Copyright 2026 yusancky，采用 [Apache License 2.0](LICENSE)。第三方资源与版权声明见 [NOTICE.md](NOTICE.md)。
