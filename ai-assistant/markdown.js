/**
 * AI Study Assistant — safe Markdown/GFM/LaTeX renderer (never trusts model HTML)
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
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.AIMarkdown = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  const KEYWORDS =
    /\b(const|let|var|function|return|if|else|for|while|class|import|export|from|def|print|int|float|str|True|False|None|async|await|new|try|catch|throw|public|private|interface|type|SELECT|FROM|WHERE)\b/g;
  const NUM = /\b(\d+(\.\d+)?)\b/g;

  function highlight(text, lang) {
    // tokenize on plain text nodes only, no HTML injection
    const frag = document.createDocumentFragment();
    let re =
      /('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|\/\/.*$|\/\*[\s\S]*?\*\/|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*\b)/gm;
    let last = 0,
      m;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last)
        frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      const tok = m[0];
      let cls = "";
      if (/^['"`]/.test(tok)) cls = "tok-str";
      else if (/^\/\//.test(tok) || /^\/\*/.test(tok)) cls = "tok-com";
      else if (/^\d/.test(tok)) cls = "tok-num";
      else if (
        /^(const|let|var|function|return|if|else|for|while|class|import|export|from|def|print|int|float|str|True|False|None|async|await|new|try|catch|throw|public|private|interface|type|SELECT|FROM|WHERE)$/.test(
          tok,
        )
      )
        cls = "tok-kw";
      if (cls) {
        const s = document.createElement("span");
        s.className = cls;
        s.textContent = tok;
        frag.appendChild(s);
      } else frag.appendChild(document.createTextNode(tok));
      last = m.index + tok.length;
    }
    if (last < text.length)
      frag.appendChild(document.createTextNode(text.slice(last)));
    return frag;
  }

  function katexNode(tex, display) {
    const wrap = document.createElement("span");
    wrap.className = display ? "math-display" : "math-inline";
    if (root.katex && typeof root.katex.renderToString === "function") {
      try {
        wrap.innerHTML = root.katex.renderToString(tex, {
          displayMode: !!display,
          output: "html",
          throwOnError: false,
          strict: false,
        });
        return wrap;
      } catch (_) {}
    }
    wrap.textContent = (display ? "$$" : "$") + tex + (display ? "$$" : "$");
    wrap.classList.add("math-fallback");
    return wrap;
  }

  function inline(el, text) {
    const parts = text.split(
      /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^$\n]+?\$|\\\([^\n]+?\\\)|`[^`\n]+`|\[[^\]\n]+\]\((https?:\/\/[^\s)]+)\)|!?\*\*[^*]+\*\*|\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_|~~[^~]+~~)/g,
    );
    for (const p of parts) {
      if (!p) continue;
      if (p.startsWith("$$") && p.endsWith("$$") && p.length > 4) {
        el.appendChild(katexNode(p.slice(2, -2), true));
        continue;
      }
      if (p.startsWith("\\[") && p.endsWith("\\]") && p.length > 4) {
        el.appendChild(katexNode(p.slice(2, -2), true));
        continue;
      }
      if (p.startsWith("$") && p.endsWith("$") && p.length > 2) {
        el.appendChild(katexNode(p.slice(1, -1), false));
        continue;
      }
      if (p.startsWith("\\(") && p.endsWith("\\)") && p.length > 4) {
        el.appendChild(katexNode(p.slice(2, -2), false));
        continue;
      }
      if (p.startsWith("`") && p.endsWith("`") && p.length > 2) {
        const c = document.createElement("code");
        c.className = "ai-inline-code";
        c.textContent = p.slice(1, -1);
        el.appendChild(c);
        continue;
      }
      const link = p.match(/^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (link) {
        const a = document.createElement("a");
        a.href = link[2];
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = link[1];
        el.appendChild(a);
        continue;
      }
      if (
        (p.startsWith("**") && p.endsWith("**")) ||
        (p.startsWith("__") && p.endsWith("__"))
      ) {
        const b = document.createElement("strong");
        b.textContent = p.slice(2, -2);
        el.appendChild(b);
        continue;
      }
      if (
        (p.startsWith("*") && p.endsWith("*")) ||
        (p.startsWith("_") && p.endsWith("_"))
      ) {
        const i = document.createElement("em");
        i.textContent = p.slice(1, -1);
        el.appendChild(i);
        continue;
      }
      if (p.startsWith("~~") && p.endsWith("~~")) {
        const d = document.createElement("del");
        d.textContent = p.slice(2, -2);
        el.appendChild(d);
        continue;
      }
      // escape any raw <...> by always using textContent
      el.appendChild(document.createTextNode(p));
    }
  }

  function renderInto(container, text) {
    container.textContent = "";
    const lines = String(text || "")
      .replace(/\r\n/g, "\n")
      .split("\n");
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i++;
        continue;
      }

      // fenced code block
      const fence = line.match(/^\s*```\s*(\S*)\s*$/);
      if (fence) {
        const lang = fence[1] || "";
        const codeLines = [];
        i++;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i++;
        }
        i++;
        const pre = document.createElement("pre");
        const code = document.createElement("code");
        if (lang) code.className = "lang-" + lang;
        code.appendChild(highlight(codeLines.join("\n"), lang));
        pre.appendChild(code);
        const bar = document.createElement("div");
        bar.className = "ai-code-toolbar";
        const tag = document.createElement("span");
        tag.textContent = lang || "code";
        const copy = document.createElement("button");
        copy.type = "button";
        copy.className = "ai-code-copy";
        copy.textContent = "复制";
        copy.addEventListener(
          "click",
          () =>
            navigator.clipboard &&
            navigator.clipboard.writeText(codeLines.join("\n")).then(() => {
              copy.textContent = "已复制";
              setTimeout(() => {
                copy.textContent = "复制";
              }, 1200);
            }),
        );
        bar.appendChild(tag);
        bar.appendChild(copy);
        const box = document.createElement("div");
        box.className = "ai-code-box";
        box.appendChild(bar);
        box.appendChild(pre);
        container.appendChild(box);
        continue;
      }

      // display math block: $$ ... $$ or \[ ... \]
      if (/^\s*\$\$\s*$/.test(line) || /^\s*\\\[\s*$/.test(line)) {
        const close = /^\s*\$\$\s*$/.test(line)
          ? /^\s*\$\$\s*$/
          : /^\s*\\\]\s*$/;
        const buf = [];
        i++;
        while (i < lines.length && !close.test(lines[i])) {
          buf.push(lines[i]);
          i++;
        }
        i++;
        container.appendChild(katexNode(buf.join("\n"), true));
        continue;
      }
      // single-line display math: \[ ... \]
      if (/^\s*\\\[[\s\S]+?\\\]\s*$/.test(line)) {
        container.appendChild(katexNode(line.trim().slice(2, -2).trim(), true));
        i++;
        continue;
      }

      // heading
      const h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) {
        const el = document.createElement("h" + h[1].length);
        inline(el, h[2]);
        container.appendChild(el);
        i++;
        continue;
      }

      // horizontal rule
      if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
        container.appendChild(document.createElement("hr"));
        i++;
        continue;
      }

      // GFM table
      if (
        line.includes("|") &&
        i + 1 < lines.length &&
        /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1]) &&
        lines[i + 1].includes("-")
      ) {
        const split = (s) =>
          s
            .trim()
            .replace(/^\||\|$/g, "")
            .split("|")
            .map((x) => x.trim());
        const headers = split(line);
        i += 2;
        const table = document.createElement("table");
        const thead = document.createElement("thead");
        const trh = document.createElement("tr");
        headers.forEach((x) => {
          const th = document.createElement("th");
          inline(th, x);
          trh.appendChild(th);
        });
        thead.appendChild(trh);
        table.appendChild(thead);
        const tbody = document.createElement("tbody");
        while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
          const tr = document.createElement("tr");
          split(lines[i]).forEach((x) => {
            const td = document.createElement("td");
            inline(td, x);
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
          i++;
        }
        table.appendChild(tbody);
        container.appendChild(table);
        continue;
      }

      // blockquote
      if (/^\s*>\s?/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          buf.push(lines[i].replace(/^\s*>\s?/, ""));
          i++;
        }
        const q = document.createElement("blockquote");
        renderInto(q, buf.join("\n"));
        container.appendChild(q);
        continue;
      }

      // list (ordered / unordered / task)
      const liMatch = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
      if (liMatch) {
        const ordered = /\d/.test(liMatch[2]);
        const list = document.createElement(ordered ? "ol" : "ul");
        while (i < lines.length) {
          const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
          if (!m || /\d/.test(m[2]) !== ordered) break;
          const li = document.createElement("li");
          let body = m[3];
          const task = body.match(/^\[([ xX])\]\s*(.*)$/);
          if (task) {
            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.disabled = true;
            cb.checked = task[1].toLowerCase() === "x";
            li.appendChild(cb);
            li.appendChild(document.createTextNode(" "));
            body = task[2];
          }
          inline(li, body);
          list.appendChild(li);
          i++;
        }
        container.appendChild(list);
        continue;
      }

      // paragraph
      const p = document.createElement("p");
      inline(p, line);
      container.appendChild(p);
      i++;
    }
  }

  return { renderInto, highlight, katexNode };
});
