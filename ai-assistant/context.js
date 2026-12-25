/**
 * AI Study Assistant — Question context & conversation lifecycle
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
  root.AIContext = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function computeFingerprint(ids) {
    return Array.from(new Set(ids.map(String)))
      .sort()
      .join("|");
  }

  function resolveImage(ref) {
    if (!ref) return "";
    const imgs =
      (typeof globalThis !== "undefined" && globalThis.QUESTION_IMAGES) || {};
    return imgs[ref] || ref;
  }

  function makeSnapshot(ids, questionMap) {
    return Array.from(new Set(ids.map(String)))
      .sort()
      .map((id) => {
        const q = questionMap[id];
        if (!q) return null;
        return JSON.parse(
          JSON.stringify({
            id: q.id,
            exam: q.exam,
            number: q.number,
            title: q.title,
            questionText: q.questionText || "",
            questionImages: (q.questionImages || []).map(resolveImage),
            answerText: q.answerText || q.answer || "",
            answerImages: (q.answerImages || []).map(resolveImage),
            isMultipleChoice: !!q.isMultipleChoice,
          }),
        );
      })
      .filter(Boolean);
  }

  /* Context blocks: strictly question stem + answer only.
     Text stays text (with TeX), images are passed as image blocks (data URI).
     No explanation, ID, exam, number or title is sent to the AI. */
  function buildContextBlocks(snapshot) {
    if (!snapshot || !snapshot.length) return [];
    const blocks = [];
    snapshot.forEach((q, i) => {
      if (i > 0) blocks.push({ type: "text", text: "\n\n---\n\n" });
      blocks.push({
        type: "text",
        text: "【题目 " + (i + 1) + "】\n题面：" + (q.questionText || ""),
      });
      (q.questionImages || []).forEach((url) => {
        if (url) blocks.push({ type: "image", url });
      });
      const answerText = q.answerText || "";
      const answerImages = (q.answerImages || []).filter(Boolean);
      if (answerText || answerImages.length) {
        blocks.push({ type: "text", text: "参考答案：" + answerText });
        answerImages.forEach((url) => blocks.push({ type: "image", url }));
      }
    });
    return blocks;
  }

  function blocksToPlainText(blocks) {
    return (blocks || [])
      .map((b) => (b.type === "text" ? b.text : "[图片：以图片形式随消息发送]"))
      .join("\n");
  }

  /* Plain-text fallback for providers without vision / text-only contexts */
  function buildContextMessage(snapshot) {
    const blocks = buildContextBlocks(snapshot);
    if (!blocks.length) return "";
    return (
      blocksToPlainText(blocks) +
      "\n\n请基于以上题目内容回答用户的问题，使用中文，公式请用 KaTeX 支持的 LaTeX 语法表示。"
    );
  }

  function buildRequestMessage(snapshot, userText) {
    const blocks = buildContextBlocks(snapshot);
    if (!blocks.length) return { role: "user", content: userText };
    const hasImage = blocks.some((b) => b.type === "image");
    const text = blocksToPlainText(blocks) + "\n\n" + (userText || "");
    if (!hasImage) return { role: "user", content: text };
    return {
      role: "user",
      content: blocks.concat([
        { type: "text", text: "\n\n" + (userText || "") },
      ]),
    };
  }

  class QuestionContextManager {
    constructor(options) {
      const o = options || {};
      this.questionMap = o.questionMap || {};
      this.debounceMs = o.debounceMs == null ? 300 : o.debounceMs;
      this.onChange =
        typeof o.onChange === "function" ? o.onChange : function () {};
      this.selected = new Set();
      this.lastFingerprint = null;
      this.timer = null;
      this.changeCount = 0;
    }
    setSelected(ids) {
      this.selected = new Set(
        Array.from(ids || [])
          .map(String)
          .filter((id) => this.questionMap[id]),
      );
      this.schedule();
    }
    toggle(id, checked) {
      id = String(id);
      if (!this.questionMap[id]) return;
      if (checked) this.selected.add(id);
      else this.selected.delete(id);
      this.schedule();
    }
    clear() {
      this.selected.clear();
      this.schedule();
    }
    schedule() {
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.timer = null;
        this.flush();
      }, this.debounceMs);
    }
    flush() {
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      const ids = Array.from(this.selected);
      const fp = computeFingerprint(ids);
      if (fp === this.lastFingerprint) return false;
      this.lastFingerprint = fp;
      this.changeCount++;
      const snapshot = makeSnapshot(ids, this.questionMap);
      this.onChange({
        fingerprint: fp,
        ids: ids,
        snapshot: snapshot,
        isEmpty: !ids.length,
      });
      return true;
    }
    currentFingerprint() {
      return computeFingerprint(Array.from(this.selected));
    }
    currentSnapshot() {
      return makeSnapshot(Array.from(this.selected), this.questionMap);
    }
  }

  return {
    computeFingerprint,
    makeSnapshot,
    resolveImage,
    buildContextBlocks,
    blocksToPlainText,
    buildContextMessage,
    buildRequestMessage,
    QuestionContextManager,
  };
});
