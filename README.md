# PaperCrate

PaperCrate 是部署在 Netlify 的静态试卷浏览与 BYOK AI 学习助手，无需后端。

Demo：https://PaperCrate.Netlify.app/

## 快速开始

1. 点工具栏 **「导入试卷」**，在弹窗中点击或拖入试卷 JSON，或粘贴链接点 **「从链接导入」**；底部 **「支持导入的文件类型」** 查看格式说明。导入结果保存在本机，刷新后仍在，标签上的 `×` 可移除。
2. 点击题下灰色框展开答案与解析；工具栏可 **显示全部答案**、开启 **选择题使用磨砂答案**（悬停看清）。
3. 点 **「AI Study Assistant」** 打开侧栏，右上角 **「配置」** 添加模型：按三步选择预设或从空白开始，填写连接信息与高级选项后保存。
4. 勾选题目右上角 **「选入 AI」**，在输入框提问（Enter 发送，Shift+Enter 换行）。只有发送过问题的对话会进入 **「对话历史」**。

## 试卷格式

试卷为 JSON 文件，图片以 base64 data URI 内嵌或使用可访问 URL。字段说明与转换规范见 [papercrate-exam-json/SKILL.md](papercrate-exam-json/SKILL.md)；项目结构与扩展方式见 [AGENTS.md](AGENTS.md)。

## AI 助手

### 支持的协议

- OpenAI Chat Completions 兼容协议
- Anthropic Messages 原生协议

### 数据与密钥

- 导入试卷存于浏览器 IndexedDB（`papercrate_exams_db`）；对话、消息与模型配置存于独立的 IndexedDB 库，API Key 经 Web Crypto AES-GCM 加密后仅存本机。
- 传入 AI 的上下文仅包含勾选题目的题面与答案，图片以图片块传入，不含解析与题目元信息。
- 「删除全部 AI 数据」只清空 AI 对话、消息与模型配置，不影响已导入试卷。

### 安全与来源

- 站点为纯静态页面，不含跟踪器、遥测、统计脚本或后台上传。网络请求仅发生在加载 KaTeX CDN、读取同源 `exams/manifest.json` 与内置试卷、主动点击「从链接导入」、请求所配置的模型 API，以及浏览器加载导入 JSON 中的图片地址。
- 只导入可信来源的试卷 JSON：文件可包含外部图片 URL（浏览器会向对应服务器发起请求），超大内嵌图片会占用本地空间，题面与答案文本会作为上下文发送给你选择的模型服务。
- 文本按纯文本转义渲染，不执行 HTML/脚本，颜色值仅接受白名单。

## 部署

直接将本项目部署到 Netlify，无需构建命令或环境变量。若自行配置 CSP，需放行 KaTeX CDN 与所用模型 API 域名。

## 许可

Copyright 2026 yusancky

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.

本项目采用 [Apache License 2.0](LICENSE)。

第三方资源与版权声明见 [NOTICE.md](NOTICE.md)。
