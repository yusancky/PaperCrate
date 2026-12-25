---
name: papercrate-exam-json
description: 将试卷与参考答案转换为 PaperCrate 可导入的试卷 JSON 文件；在转换试题、整理题库或生成试卷 JSON 时使用。
---

# PaperCrate 试卷 JSON 转换规范

把一份试卷转换成一个 JSON 对象，供 PaperCrate 导入与展示。页面按「单题 + 紧跟隐藏的答案与解析」渲染，并支持勾选题目送入 AI 提问。

## 基础样例

数学练习卷（纯文本 + KaTeX 公式，不含图片）：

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
    },
    {
      "id": "math-2026-01-Q2",
      "number": "Q2",
      "title": "填空题",
      "isMultipleChoice": false,
      "questionText": "若 $x+3=7$，则 $x=$ ______。",
      "questionImages": [],
      "answerText": "$x=4$",
      "answerImages": [],
      "explain": "两边同时减去 $3$，得到 $x=7-3=4$。"
    },
    {
      "id": "math-2026-01-Q3",
      "number": "Q3",
      "title": "计算题",
      "isMultipleChoice": false,
      "questionText": "解方程 $2x-4=0$。",
      "questionImages": [],
      "answerText": "$x=2$",
      "answerImages": [],
      "explain": "移项得 $2x=4$，两边除以 $2$ 得 $x=2$。"
    }
  ]
}
```

图片题样例（题面与答案均为扫描图，用 base64 data URI 内嵌）：

```json
{
  "id": "math-2026-02",
  "title": "几何练习",
  "questions": [
    {
      "id": "math-2026-02-Q1",
      "number": "Q1",
      "title": "证明题",
      "isMultipleChoice": false,
      "questionText": "",
      "questionImages": ["data:image/png;base64,iVBORw0KGgoAAA..."],
      "answerText": "",
      "answerImages": ["data:image/png;base64,iVBORw0KGgoAAA..."],
      "explain": ""
    }
  ]
}
```

## 文件结构

导入时接受以下三种形式，推荐「单个试卷对象」：

1. 单个试卷对象：`{ "id": "...", "title": "...", "questions": [...] }`
2. 多套试卷数组：`[{...}, {...}]`
3. 带 `exams` 键的对象：`{ "exams": [{...}, {...}] }`

### 顶层字段

| 字段        | 必需 | 说明                                                    |
| ----------- | ---- | ------------------------------------------------------- |
| `id`        | 是   | 试卷唯一标识，建议用英文小写与连字符，如 `math-2026-01` |
| `title`     | 是   | 显示的试卷名称，如 `基础数学练习 1`                     |
| `questions` | 是   | 题目数组，按试卷原顺序排列                              |

### 题目字段

| 字段               | 必需 | 说明                                                                         |
| ------------------ | ---- | ---------------------------------------------------------------------------- |
| `id`               | 否   | 题目全局唯一标识；省略时按 `试卷id-Q序号` 生成                               |
| `number`           | 否   | 蓝色徽章中显示的题号，如 `Q1`、`1`、`1.1`；省略时为 `Q序号`                  |
| `title`            | 否   | 题号右侧的题型/分值说明，如 `选择题`、`计算题（10 分）`；省略时为 `题 序号`  |
| `isMultipleChoice` | 否   | 布尔值；为 `true` 时答案值（不含「答案：」前缀）受「选择题使用磨砂答案」控制 |
| `questionText`     | 否   | 题面纯文本（可含 KaTeX 公式与富文本）；有 `questionImages` 时也可同时存在    |
| `questionImages`   | 否   | 题面图片数组，见「图片」                                                     |
| `answerText`       | 否   | 参考答案纯文本；不含「答案：」前缀，页面自动添加                             |
| `answerImages`     | 否   | 参考答案图片数组，见「图片」                                                 |
| `explain`          | 否   | 解析纯文本；不含「解析：」前缀，页面自动添加                                 |

没有答案的题目可省略 `answerText`、`answerImages`、`explain`；页面显示「暂无参考答案」，AI 上下文也省略参考答案行。

## 文本写法

### KaTeX 公式

公式由 KaTeX 渲染，支持四种定界符：`$...$`（行内）、`$$...$$`（独立成行）、`\(...\)`（行内）、`\[...\]`（独立成行）。

**JSON 中的反斜杠必须双写**：例如 `\frac{1}{2}` 在 JSON 字符串里写成 `"$\\frac{1}{2}$"`；换行写成 `\n`，制表符写成 `\t`。

### 富文本

- 加粗：`**加粗**` 或 `__加粗__`
- 斜体：`*斜体*` 或 `_斜体_`
- 颜色：`[[red]]红色文字[[/]]`，颜色名支持 `red`、`orange`、`yellow`、`green`、`blue`、`purple`、`gray`、`black`，也支持十六进制色值如 `[[#1D4ED8]]蓝色文字[[/]]`

颜色标记内可以包含粗体、斜体和 KaTeX 公式，例如 `[[blue]]结论：$E=mc^2$[[/]]`。不要写 HTML 标签，它们会被转义为普通文本显示。

选项之间用 `\n` 或 `\t` 分隔；`questionText` 只放题面与选项，不要把答案或解析混进去。

## 图片

`questionImages` / `answerImages` 为数组，元素支持三种写法（单个字符串也可直接使用；字段可省略或为空数组）：

- base64 data URI：`"data:image/png;base64,iVBOR..."`，推荐用于离线与稳定展示；上方样例中的 `...` 仅为示意，实际文件必须写入完整 base64
- 绝对 URL：`"https://example.com/q1.png"`（以 `/` 开头的路径也可用，链接导入时按链接所在目录解析）
- 对象形式：`{ "src": "..." }`，键名也可用 `url` 或 `data`

仅接受 `data:image/` 类型的 data URI、http(s) 地址及 `/` 或相对路径；其他协议会被忽略。转换扫描件时，建议按题裁剪题面与答案，转成 JPEG/PNG 后以 base64 内嵌，避免外部链接失效或跨域问题。

## 校验

生成 JSON 后运行随附脚本检查结构、字段、图片地址与常见转义错误（如 `\times` 漏写反斜杠变成制表符）：

```bash
node papercrate-exam-json/scripts/validate.js path/to/exam.json
```

支持一次传入多个文件；有语法或结构错误时以非零状态退出，警告不阻止导入。

## 转换核对清单

- [ ] JSON 合法：使用双引号、无尾逗号、反斜杠已双写
- [ ] `id`、`title`、`questions` 齐全，题目 `id` 不重复
- [ ] 选择题已设 `isMultipleChoice: true`，答案值只写具体选项与内容（如 `B) 5`）
- [ ] 题面、答案、解析分放三个字段，不含「答案：」「解析：」前缀
- [ ] 图片已内嵌为完整 data URI，或为可访问的绝对 URL
- [ ] 已通过 `scripts/validate.js` 校验
- [ ] 保存为 `.json` 文件，通过页面「导入试卷」弹窗上传或链接导入
