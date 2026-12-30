#!/usr/bin/env node
/**
 * 校验 PaperCrate 试卷 JSON：node scripts/validate.js path/to/exam.json [...]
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
"use strict";
const fs = require("fs");

const LATEX =
  "times|theta|frac|sqrt|tan|to|tau|cdot|div|pm|mp|le|ge|neq|approx|infty|sum|int|lim|alpha|beta|gamma|delta|pi|sigma|omega|mu|lambda|varepsilon|circ|degree|text|mathrm|mathbf|left|right|begin|end|quad|qquad|dots|ldots|cdots|overrightarrow|hat|bar|vec|ddot";
const LATEX_SET = new Set(LATEX.split("|"));
const TAB_CMD = /\t([a-zA-Z]+)/g;
const COLORS = "red|orange|yellow|green|blue|purple|gray|black|#[0-9a-fA-F]{6}";
const OPEN_COLOR = new RegExp("\\[\\[\\s*(" + COLORS + ")\\s*\\]\\]", "gi");

function validateExam(raw, label) {
  const errs = [],
    warns = [];
  const add = (arr, msg) => arr.push(label + ": " + msg);
  const list = Array.isArray(raw)
    ? raw
    : raw && Array.isArray(raw.exams)
      ? raw.exams
      : [raw];
  if (!list.length || list.some((e) => !e || typeof e !== "object")) {
    add(errs, '顶层必须是一个试卷对象、试卷数组或 { "exams": [...] }');
    return { errs, warns, count: 0 };
  }
  let count = 0;
  const examIds = new Set();
  list.forEach((e, ei) => {
    const tag = "试卷[" + ei + "]";
    if (!e.id || typeof e.id !== "string") add(errs, tag + " 缺少字符串 id");
    else if (examIds.has(e.id)) add(errs, tag + " 试卷 id 重复：" + e.id);
    else examIds.add(e.id);
    if (!e.title || typeof e.title !== "string")
      add(errs, tag + " 缺少字符串 title");
    if (!Array.isArray(e.questions) || !e.questions.length) {
      add(errs, tag + " 缺少非空 questions 数组");
      return;
    }
    const ids = new Set();
    e.questions.forEach((q, qi) => {
      const p = tag + " Q[" + qi + "]";
      count++;
      if (!q || typeof q !== "object") {
        add(errs, p + " 必须是对象");
        return;
      }
      if (q.id !== undefined) {
        if (typeof q.id !== "string") add(errs, p + " id 必须是字符串");
        else if (ids.has(q.id)) add(errs, p + " id 重复：" + q.id);
        else ids.add(q.id);
      }
      ["number", "title", "questionText", "answerText", "explain"].forEach(
        (k) => {
          if (q[k] !== undefined && typeof q[k] !== "string")
            add(errs, p + " " + k + " 必须是字符串");
        },
      );
      if (
        q.isMultipleChoice !== undefined &&
        typeof q.isMultipleChoice !== "boolean"
      ) {
        add(errs, p + " isMultipleChoice 必须是布尔值");
      }
      ["questionImages", "answerImages"].forEach((k) => {
        const v = q[k];
        if (v === undefined) return;
        const arr = Array.isArray(v) ? v : [v];
        arr.forEach((img, ii) => {
          const s =
            typeof img === "string"
              ? img
              : img && (img.src || img.url || img.data);
          if (typeof s !== "string" || !s) {
            add(errs, p + " " + k + "[" + ii + "] 图片路径无效");
            return;
          }
          if (/^data:image\//.test(s)) {
            if (s.includes("..."))
              add(
                warns,
                p +
                  " " +
                  k +
                  "[" +
                  ii +
                  "] 含省略号占位，实际文件须写入完整 base64",
              );
            else if (
              !/^data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+$/.test(s)
            ) {
              add(errs, p + " " + k + "[" + ii + "] base64 data URI 不完整");
            }
          } else if (!/^https?:\/\//.test(s) && !s.startsWith("/")) {
            add(
              warns,
              p +
                " " +
                k +
                "[" +
                ii +
                "] 非绝对图片地址，建议用 data URI 或 https URL",
            );
          }
        });
      });
      [
        ["questionText", "题面"],
        ["answerText", "答案"],
        ["explain", "解析"],
      ].forEach(([k, name]) => {
        const s = q[k] || "";
        if (typeof s !== "string") return;
        if (s.includes("答案：") || s.includes("解析：")) {
          add(
            warns,
            p + " " + name + " 含「答案：」「解析：」前缀，页面会自动添加",
          );
        }
        TAB_CMD.lastIndex = 0;
        let tm;
        while ((tm = TAB_CMD.exec(s))) {
          if (LATEX_SET.has("t" + tm[1])) {
            add(
              errs,
              p +
                " " +
                name +
                " 含制表符+\\ " +
                tm[1] +
                "，JSON 中 LaTeX 反斜杠应双写为 \\\\t" +
                tm[1],
            );
            break;
          }
        }
        let opens = 0;
        OPEN_COLOR.lastIndex = 0;
        let cm;
        while ((cm = OPEN_COLOR.exec(s))) opens++;
        const closes = (s.match(/\[\[\/\]\]/g) || []).length;
        if (opens !== closes)
          add(
            warns,
            p +
              " " +
              name +
              " 颜色标记开闭不匹配（" +
              opens +
              " 开 / " +
              closes +
              " 闭）",
          );
      });
    });
  });
  return { errs, warns, count };
}

const files = process.argv.slice(2);
if (!files.length) {
  console.error("用法：node scripts/validate.js <exam.json> [more.json ...]");
  process.exit(1);
}
let bad = 0,
  total = 0;
for (const f of files) {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(f, "utf8"));
  } catch (e) {
    console.error("✗ " + f + ": JSON 解析失败 — " + e.message);
    bad++;
    continue;
  }
  const r = validateExam(raw, f);
  r.errs.forEach((m) => console.error("✗ " + m));
  r.warns.forEach((m) => console.warn("! " + m));
  if (!r.errs.length) console.log("✓ " + f + "（" + r.count + " 题）");
  if (r.errs.length) bad++;
  total += r.count;
}
console.log(
  "共校验 " +
    files.length +
    " 个文件、" +
    total +
    " 题；错误文件 " +
    bad +
    " 个",
);
process.exit(bad ? 1 : 0);
