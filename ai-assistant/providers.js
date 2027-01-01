/**
 * AI Study Assistant — Provider layer (BYOK, browser direct connection, no proxy)
 *
 * Copyright 2026 yusancky
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.AIProviders = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const PRESETS = [
    {
      id: "openai",
      name: "OpenAI ChatGPT",
      protocol: "openai-compatible",
      baseURL: "https://api.openai.com/v1",
      model: "",
    },
    {
      id: "gemini",
      name: "Google Gemini",
      protocol: "openai-compatible",
      baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "",
    },
    {
      id: "anthropic",
      name: "Anthropic Claude",
      protocol: "anthropic",
      baseURL: "https://api.anthropic.com",
      model: "",
    },
    {
      id: "tencent",
      name: "腾讯混元",
      protocol: "openai-compatible",
      baseURL: "https://api.hunyuan.cloud.tencent.com/v1",
      model: "",
    },
    {
      id: "qianwen",
      name: "千问 AI 平台",
      protocol: "openai-compatible",
      baseURL: "https://cn-beijing.maas.qianwenaiapi.com/compatible-mode/v1",
      model: "",
    },
    {
      id: "deepseek",
      name: "DeepSeek",
      protocol: "openai-compatible",
      baseURL: "https://api.deepseek.com",
      model: "",
    },
    {
      id: "kimi",
      name: "月之暗面 Kimi",
      protocol: "openai-compatible",
      baseURL: "https://api.moonshot.cn/v1",
      model: "",
    },
    {
      id: "mimo",
      name: "小米 MiMO",
      protocol: "openai-compatible",
      baseURL: "https://api.xiaomimimo.com/v1",
      model: "",
    },
  ];

  function normalizeBaseURL(url, protocol) {
    let s = String(url || "")
      .trim()
      .replace(/\/+$/, "");
    if (!s) return "";
    if (protocol !== "anthropic") {
      s = s.replace(/\/chat\/completions$/i, "");
      if (/\/models$/i.test(s)) s = s.replace(/\/models$/i, "");
    } else {
      s = s.replace(/\/v1\/messages$/i, "").replace(/\/messages$/i, "");
      if (!/\/v1$/i.test(s)) s += "/v1";
    }
    return s;
  }

  function joinURL(base, path) {
    return normalizeBaseURL(base, "openai-compatible") + path;
  }

  function mapHttpError(status, detail) {
    const msg = String(detail || "").slice(0, 300);
    switch (status) {
      case 401:
      case 403:
        return (
          "API Key 无效或权限不足 (HTTP " +
          status +
          ")" +
          (msg ? "：" + msg : "")
        );
      case 429:
        return "请求频率或额度受限 (HTTP 429)" + (msg ? "：" + msg : "");
      case 404:
        return "Base URL 或 Model 不正确 (HTTP 404)" + (msg ? "：" + msg : "");
      case 400:
        return "请求参数不受支持 (HTTP 400)" + (msg ? "：" + msg : "");
      default:
        return "请求失败 (HTTP " + status + ")" + (msg ? "：" + msg : "");
    }
  }

  function normalizeError(err) {
    if (!err) return new Error("未知错误");
    if (err.name === "AbortError") return err;
    if (err.isFriendly) return err;
    const m = String(err.message || err);
    if (/Failed to fetch|NetworkError|Network request failed/i.test(m)) {
      const e = new Error(
        "网络连接失败（或服务端不允许当前网页跨域访问 CORS）",
      );
      e.isFriendly = true;
      return e;
    }
    if (/timeout|超时/i.test(m)) {
      const e = new Error("请求超时");
      e.isFriendly = true;
      return e;
    }
    return err instanceof Error ? err : new Error(m);
  }

  function parseErrorBody(text) {
    try {
      const j = JSON.parse(text);
      return (
        (j.error && (j.error.message || j.error.type)) || j.message || text
      );
    } catch (_) {
      return text;
    }
  }

  /* SSE parser: yields {event, data} objects from a ReadableStream reader */
  async function* parseSSE(reader) {
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let eventName = "";
    let dataLines = [];
    function* dispatch() {
      if (dataLines.length)
        yield { event: eventName, data: dataLines.join("\n") };
      dataLines = [];
      eventName = "";
    }
    function* processLine(line) {
      if (line === "") return yield* dispatch();
      if (line.startsWith(":")) return;
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
        return;
      }
      if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, idx).replace(/\r$/, "");
        buffer = buffer.slice(idx + 1);
        yield* processLine(line);
      }
    }
    buffer += decoder.decode();
    buffer = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    if (buffer) yield* processLine(buffer);
    yield* dispatch();
  }

  function extractOpenAIDelta(parsed) {
    if (!parsed || parsed.error) return null;
    const choices = parsed.choices;
    if (!choices || !choices.length) return null;
    const d = choices[0].delta || choices[0].message || {};
    return typeof d.content === "string" ? d.content : "";
  }

  function extractAnthropicDelta(parsed, eventName) {
    if (!parsed) return null;
    if (parsed.type === "error" || eventName === "error") {
      throw new Error(
        (parsed.error && parsed.error.message) || "Anthropic 流式错误",
      );
    }
    if (parsed.type === "content_block_delta" && parsed.delta) {
      return typeof parsed.delta.text === "string" ? parsed.delta.text : "";
    }
    return "";
  }

  function buildHeaders(config, isAnthropic) {
    const headers = { "Content-Type": "application/json" };
    if (isAnthropic) {
      headers["x-api-key"] = config.apiKey || "";
      headers["anthropic-version"] = "2023-06-01";
      headers["anthropic-dangerous-direct-browser-access"] = "true";
    } else {
      headers["Authorization"] = "Bearer " + (config.apiKey || "");
    }
    if (config.customHeaders && typeof config.customHeaders === "object") {
      Object.keys(config.customHeaders).forEach((k) => {
        if (k && !/^(host|content-length|connection)$/i.test(k))
          headers[k] = String(config.customHeaders[k]);
      });
    }
    return headers;
  }

  function toOpenAIContent(content) {
    if (typeof content === "string") return content;
    if (!Array.isArray(content)) return String(content || "");
    return content
      .map((b) => {
        if (b && b.type === "image_url")
          return { type: "image_url", image_url: b.image_url };
        if (b && (b.type === "image" || b.type === "image_url")) {
          return { type: "image_url", image_url: { url: b.url || "" } };
        }
        return { type: "text", text: String((b && b.text) || "") };
      })
      .filter((x) => x.type !== "text" || x.text);
  }

  function toAnthropicContent(content) {
    if (typeof content === "string") return content;
    if (!Array.isArray(content)) return String(content || "");
    return content
      .map((b) => {
        if (!b || b.type !== "image" || !b.url)
          return { type: "text", text: String((b && b.text) || "") };
        const m = /^data:image\/([a-zA-Z0-9.+-]+);base64,([\s\S]*)$/.exec(
          b.url,
        );
        if (m)
          return {
            type: "image",
            source: {
              type: "base64",
              media_type: "image/" + m[1].toLowerCase(),
              data: m[2],
            },
          };
        if (/^https?:\/\//.test(b.url))
          return { type: "image", source: { type: "url", url: b.url } };
        return { type: "text", text: "" };
      })
      .filter((x) => x.type !== "text" || x.text);
  }

  function buildOpenAIBody(messages, config, stream) {
    const body = {
      model: String(config.model || "").trim(),
      messages: messages.map((m) => ({
        role: m.role,
        content: toOpenAIContent(m.content),
      })),
      stream: !!stream,
    };
    if (!stream) {
      if (config.maxOutputTokens !== "" && config.maxOutputTokens != null)
        body.max_tokens = Number(config.maxOutputTokens);
      if (config.temperature !== "" && config.temperature != null)
        body.temperature = Number(config.temperature);
    }
    return body;
  }

  function buildAnthropicBody(messages, config, stream) {
    const systemParts = messages
      .filter((m) => m.role === "system")
      .map((m) => m.content);
    const chat = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role, content: toAnthropicContent(m.content) }));
    const body = {
      model: String(config.model || "").trim(),
      messages: chat,
      stream: !!stream,
    };
    if (systemParts.length) body.system = systemParts.join("\n\n");
    if (config.maxOutputTokens !== "" && config.maxOutputTokens != null)
      body.max_tokens = Number(config.maxOutputTokens) || 1024;
    else if (!stream) body.max_tokens = 16;
    if (config.temperature !== "" && config.temperature != null)
      body.temperature = Number(config.temperature);
    return body;
  }

  async function doFetch(url, config, body, signal, timeoutMs) {
    const isAnthropic = config.protocol === "anthropic";
    const ctrl = new AbortController();
    const timer = setTimeout(
      () => ctrl.abort(new Error("请求超时")),
      timeoutMs || 120000,
    );
    const onAbort = () => ctrl.abort(signal.reason);
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timer);
        throw signal.reason || new Error("已停止");
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }
    try {
      const res = await fetch(url, {
        method: body ? "POST" : "GET",
        headers: buildHeaders(config, isAnthropic),
        body: body ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
        mode: "cors",
        cache: "no-store",
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const err = new Error(mapHttpError(res.status, parseErrorBody(text)));
        err.isFriendly = true;
        err.status = res.status;
        throw err;
      }
      return res;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
    }
  }

  class ChatProvider {
    constructor(config) {
      this.config = Object.assign({}, config);
      this.protocol =
        config.protocol === "anthropic" ? "anthropic" : "openai-compatible";
      this.baseURL = normalizeBaseURL(config.baseURL, this.protocol);
    }
    endpoint() {
      return this.protocol === "anthropic"
        ? this.baseURL + "/messages"
        : this.baseURL + "/chat/completions";
    }
    makeBody(messages, stream) {
      return this.protocol === "anthropic"
        ? buildAnthropicBody(messages, this.config, stream)
        : buildOpenAIBody(messages, this.config, stream);
    }
    async testConnection(options) {
      if (!this.baseURL || !this.config.model)
        throw new Error("请填写 Base URL 和 Model ID");
      const res = await doFetch(
        this.endpoint(),
        this.config,
        this.makeBody([{ role: "user", content: "ping" }], false),
        options && options.signal,
        options && options.timeoutMs,
      );
      if (this.protocol === "anthropic") {
        const j = await res.json().catch(() => ({}));
        if (!j || !j.content)
          throw new Error("响应格式不符合 Anthropic Messages API");
      } else {
        const j = await res.json().catch(() => ({}));
        if (!j || !j.choices)
          throw new Error("响应格式不符合 OpenAI Chat Completions");
      }
    }
    async *streamChat(request, signal) {
      const messages = request && request.messages ? request.messages : [];
      if (!this.baseURL || !this.config.model)
        throw new Error("请先在配置中填写 Base URL 与 Model ID");
      const res = await doFetch(
        this.endpoint(),
        this.config,
        this.makeBody(messages, true),
        signal,
        180000,
      );
      if (!res.body || !res.body.getReader)
        throw new Error("当前环境不支持流式响应");
      const reader = res.body.getReader();
      let gotText = false;
      let onAbort = null;
      if (signal) {
        if (signal.aborted) {
          try {
            reader.cancel(signal.reason);
          } catch (_) {}
          throw signal.reason || new Error("已停止");
        }
        onAbort = () => {
          try {
            reader.cancel(signal.reason);
          } catch (_) {}
        };
        signal.addEventListener("abort", onAbort, { once: true });
      }
      try {
        for await (const ev of parseSSE(reader)) {
          if (signal && signal.aborted)
            throw signal.reason || new Error("已停止");
          if (!ev.data || ev.data === "[DONE]") continue;
          let parsed;
          try {
            parsed = JSON.parse(ev.data);
          } catch (_) {
            continue;
          }
          if (parsed.error)
            throw new Error(parseErrorBody(JSON.stringify(parsed.error)));
          let delta = "";
          if (this.protocol === "anthropic") {
            delta = extractAnthropicDelta(parsed, ev.event) || "";
          } else {
            delta = extractOpenAIDelta(parsed) || "";
          }
          if (delta) {
            gotText = true;
            yield delta;
          }
        }
      } finally {
        if (signal && onAbort) signal.removeEventListener("abort", onAbort);
        try {
          reader.releaseLock();
        } catch (_) {}
      }
      if (signal && signal.aborted) throw signal.reason || new Error("已停止");
      if (!gotText) throw new Error("输出中断或未收到内容，可重试");
    }
    async fetchModels(options) {
      const url =
        normalizeBaseURL(this.config.baseURL, "openai-compatible") + "/models";
      const res = await doFetch(
        url,
        this.config,
        null,
        options && options.signal,
        15000,
      );
      if (!res.ok)
        throw new Error(
          mapHttpError(
            res.status,
            parseErrorBody(await res.text().catch(() => "")),
          ),
        );
      const j = await res.json();
      return Array.isArray(j.data)
        ? j.data.map((x) => x.id).filter(Boolean)
        : [];
    }
  }

  class OpenAICompatibleProvider extends ChatProvider {
    constructor(config) {
      super(Object.assign({}, config, { protocol: "openai-compatible" }));
    }
  }
  class AnthropicProvider extends ChatProvider {
    constructor(config) {
      super(Object.assign({}, config, { protocol: "anthropic" }));
    }
  }
  function createProvider(config) {
    return config.protocol === "anthropic"
      ? new AnthropicProvider(config)
      : new OpenAICompatibleProvider(config);
  }

  return {
    PRESETS,
    ChatProvider,
    OpenAICompatibleProvider,
    AnthropicProvider,
    createProvider,
    normalizeBaseURL,
    joinURL,
    mapHttpError,
    normalizeError,
    parseSSE,
    buildOpenAIBody,
    buildAnthropicBody,
    toOpenAIContent,
    toAnthropicContent,
    extractOpenAIDelta,
    extractAnthropicDelta,
  };
});
