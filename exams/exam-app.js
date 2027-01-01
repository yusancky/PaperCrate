/**
 * 试卷 JSON 加载、渲染与导入（保持原有 DOM 结构与交互）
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
(function () {
  "use strict";
  const root = document.getElementById("examRoot");
  if (!root) return;
  const STORE_KEY = "exam_imports_v1";
  const esc = (s) =>
    String(s == null ? "" : s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  let exams = [],
    activeId = null,
    allVisible = false,
    importSeq = 0;

  function uniqueImportId(ei) {
    return "import-" + Date.now() + "-" + ++importSeq + "-" + ei;
  }

  const normalizeImages = (v, base) =>
    (Array.isArray(v) ? v : v ? [v] : [])
      .map((x) => {
        if (typeof x === "string") {
          if (/^(data:image\/[a-zA-Z0-9.+-]+[;,]|https?:\/\/|\/)/.test(x))
            return x;
          if (base) {
            try {
              const u = new URL(x, base).href;
              return /^https?:\/\//.test(u) ? u : "";
            } catch (_) {
              return "";
            }
          }
          return "";
        }
        if (x && typeof x === "object")
          return normalizeImages(x.src || x.url || x.data, base)[0] || "";
        return "";
      })
      .filter(Boolean);

  function normalizeExam(raw, base) {
    const list = Array.isArray(raw)
      ? raw
      : raw && Array.isArray(raw.exams)
        ? raw.exams
        : [raw];
    return list.filter(Boolean).map((e, ei) => {
      const id = String(e.id || uniqueImportId(ei));
      const title = String(e.title || e.name || id);
      const questions = (Array.isArray(e.questions) ? e.questions : []).map(
        (q, qi) => ({
          id: String(q.id || id + "-Q" + (qi + 1)),
          number: String(q.number || "Q" + (qi + 1)),
          title: String(q.title || "题 " + (qi + 1)),
          isMultipleChoice: !!q.isMultipleChoice,
          questionText: String(q.questionText || ""),
          questionImages: normalizeImages(q.questionImages, base),
          answerText: String(q.answerText || ""),
          answerImages: normalizeImages(q.answerImages, base),
          explain: String(q.explain || ""),
        }),
      );
      return { id, title, questions, imported: !!e.imported };
    });
  }

  function aiEntries(exam) {
    return exam.questions.map((q) => ({
      id: q.id,
      exam: exam.title,
      number: q.number,
      title: q.title,
      questionText: q.questionText,
      questionImages: q.questionImages,
      answerText: q.answerText,
      answerImages: q.answerImages,
      isMultipleChoice: q.isMultipleChoice,
    }));
  }

  function itemHTML(q) {
    const qmode = q.questionImages.length ? "image" : "text";
    let body = "";
    if (q.questionText)
      body += '<div class="q-text">' + esc(q.questionText) + "</div>";
    q.questionImages.forEach((src) => {
      body += '<img class="page-crop" src="' + esc(src) + '" alt="题目">';
    });
    let ans = "";
    if (q.answerText)
      ans +=
        '<div class="answer-text">答案：<span class="ansval">' +
        esc(q.answerText) +
        "</span></div>";
    if (q.explain)
      ans += '<div class="explain"><b>解析：</b>' + esc(q.explain) + "</div>";
    q.answerImages.forEach((src) => {
      ans +=
        '<img class="page-crop" src="' + esc(src) + '" alt="参考答案与解析">';
    });
    const toggleHTML = ans
      ? '<button class="toggle" type="button" aria-expanded="false"><span class="txt">点击查看参考答案与解析</span><span class="arrow">▾</span></button><div class="answer" hidden>' +
        ans +
        "</div>"
      : '<button class="toggle no-answer" type="button" disabled><span class="txt">暂无参考答案</span></button>';
    return (
      '<article class="item' +
      (q.isMultipleChoice ? " mcq" : "") +
      '" data-qid="' +
      esc(q.id) +
      '" data-qmode="' +
      qmode +
      '">' +
      '<div class="item-head"><span class="badge">' +
      esc(q.number) +
      '</span><span class="qtitle">' +
      esc(q.title) +
      "</span></div>" +
      '<div class="question">' +
      body +
      "</div>" +
      toggleHTML +
      "</article>"
    );
  }

  function render() {
    if (!exams.length) {
      root.innerHTML =
        '<div class="section-head"><h2>导入试卷开始使用</h2></div>';
      return;
    }
    root.innerHTML =
      '<nav class="tabs">' +
      exams
        .map(
          (e) =>
            '<button class="tab' +
            (e.id === activeId ? " active" : "") +
            '" data-tab="' +
            esc(e.id) +
            '" type="button">' +
            esc(e.title) +
            (e.imported
              ? ' <span class="tab-del" data-del="' +
                esc(e.id) +
                '" title="移除导入试卷">×</span>'
              : "") +
            "</button>",
        )
        .join("") +
      "</nav>" +
      exams
        .map(
          (e) =>
            '<section class="panel' +
            (e.id === activeId ? " active" : "") +
            '" id="tab-' +
            esc(e.id) +
            '">' +
            '<div class="section-head"><h2>' +
            esc(e.title) +
            '</h2><span class="count">共 ' +
            e.questions.length +
            " 题</span></div>" +
            e.questions.map(itemHTML).join("") +
            "</section>",
        )
        .join("");
    if (window.AIApp)
      exams.forEach((e) => window.AIApp.registerQuestions(aiEntries(e)));
    document
      .querySelectorAll("article.item")
      .forEach((art) => window.AIApp && window.AIApp.decorateArticle(art));
    if (allVisible)
      document
        .querySelectorAll(".toggle:not(:disabled)")
        .forEach((b) => setToggle(b, true));
    if (window.renderAllTeX) window.renderAllTeX();
  }

  function setToggle(btn, open) {
    if (btn.disabled) return;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.querySelector(".txt").textContent = open
      ? "收起参考答案与解析"
      : "点击查看参考答案与解析";
    btn.nextElementSibling.hidden = !open;
  }

  const DB_NAME = "papercrate_exams_db";
  const DB_STORE = "imports";
  function openExamDB() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB 不可用"));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE))
          db.createObjectStore(DB_STORE, { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function loadImports() {
    try {
      const db = await openExamDB();
      const list = await new Promise((resolve, reject) => {
        const req = db
          .transaction(DB_STORE, "readonly")
          .objectStore(DB_STORE)
          .getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
      if (list.length)
        return normalizeExam(list).map((e) =>
          Object.assign(e, { imported: true }),
        );
    } catch (_) {}
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const list = normalizeExam(JSON.parse(raw)).map((e) =>
          Object.assign(e, { imported: true }),
        );
        if (list.length) {
          await writeImports(list);
          return list;
        }
      }
    } catch (_) {}
    return [];
  }
  async function writeImports(items) {
    const db = await openExamDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      const st = tx.objectStore(DB_STORE);
      st.clear();
      items.forEach((e) => st.put(e));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    try {
      localStorage.removeItem(STORE_KEY);
    } catch (_) {}
  }
  async function saveImports() {
    const items = exams
      .filter((e) => e.imported)
      .map((e) => Object.assign({}, e, { imported: true }));
    try {
      await writeImports(items);
    } catch (err) {
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(items));
      } catch (_) {}
      throw err;
    }
  }

  async function addImported(raw, base) {
    const list = normalizeExam(raw, base).map((e) =>
      Object.assign(e, { imported: true }),
    );
    if (!list.length || !list.some((e) => e.questions.length))
      throw new Error("文件中没有 questions 题目数组");
    const existing = new Set(exams.map((e) => e.id));
    const prevLen = exams.length;
    list.forEach((e) => {
      while (existing.has(e.id))
        e.id = e.id + "-" + Date.now() + "-" + ++importSeq;
      existing.add(e.id);
      exams.push(e);
    });
    try {
      await saveImports();
    } catch (err) {
      exams.length = prevLen;
      throw err;
    }
    activeId = list[0].id;
    render();
    document
      .querySelectorAll(".tab")
      .forEach((t) => t.classList.remove("active"));
    document
      .querySelectorAll(".panel")
      .forEach((p) => p.classList.remove("active"));
    const tab = root.querySelector(
      '.tab[data-tab="' + CSS.escape(activeId) + '"]',
    );
    const panel = document.getElementById("tab-" + activeId);
    if (tab) tab.classList.add("active");
    if (panel) panel.classList.add("active");
    window.scrollTo({ top: 0, behavior: "smooth" });
    return list.length;
  }

  function status(msg, err) {
    const el = document.getElementById("importStatus");
    if (el) {
      el.textContent = msg;
      el.style.color = err ? "#dc2626" : "#059669";
    }
  }

  root.addEventListener("click", async (ev) => {
    const del = ev.target.closest(".tab-del");
    if (del) {
      ev.stopPropagation();
      const id = del.getAttribute("data-del");
      if (!confirm("移除导入的试卷？")) return;
      exams = exams.filter((e) => e.id !== id);
      try {
        await saveImports();
      } catch (e) {
        status("保存失败：" + e.message, true);
      }
      if (activeId === id) activeId = exams.length ? exams[0].id : null;
      render();
      document
        .querySelectorAll(".tab")
        .forEach((t) => t.classList.remove("active"));
      document
        .querySelectorAll(".panel")
        .forEach((p) => p.classList.remove("active"));
      const tab = root.querySelector(
        '.tab[data-tab="' + CSS.escape(activeId) + '"]',
      );
      const panel = document.getElementById("tab-" + activeId);
      if (tab) tab.classList.add("active");
      if (panel) panel.classList.add("active");
      return;
    }
    const tab = ev.target.closest(".tab");
    if (tab) {
      activeId = tab.dataset.tab;
      document
        .querySelectorAll(".tab")
        .forEach((t) => t.classList.remove("active"));
      document
        .querySelectorAll(".panel")
        .forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      const panel = document.getElementById("tab-" + activeId);
      if (panel) panel.classList.add("active");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const btn = ev.target.closest(".toggle");
    if (btn) setToggle(btn, btn.getAttribute("aria-expanded") !== "true");
  });

  const showAllBtn = document.getElementById("showAll");
  if (showAllBtn)
    showAllBtn.addEventListener("click", () => {
      allVisible = !allVisible;
      document
        .querySelectorAll(".toggle:not(:disabled)")
        .forEach((b) => setToggle(b, allVisible));
      showAllBtn.textContent = allVisible ? "隐藏全部答案" : "显示全部答案";
    });
  const frostBtn = document.getElementById("frostBtn");
  if (frostBtn)
    frostBtn.addEventListener("click", () => {
      const on = frostBtn.getAttribute("aria-pressed") !== "true";
      frostBtn.setAttribute("aria-pressed", on ? "true" : "false");
      document.body.classList.toggle("frost", on);
    });

  const importModal = document.getElementById("importModal");
  const helpModal = document.getElementById("helpModal");
  const drop = document.getElementById("importDrop");
  const fileInput = document.getElementById("importFile");
  const urlInput = document.getElementById("importUrl");
  const importBtn = document.getElementById("importBtn");
  const urlBtn = document.getElementById("importUrlBtn");
  const helpBtn = document.getElementById("importHelpBtn");
  const toggleModal = (m, on) => {
    if (m) m.hidden = !on;
  };
  const closeModals = () => {
    toggleModal(importModal, false);
    toggleModal(helpModal, false);
    status("");
  };
  const closeHelp = () => toggleModal(helpModal, false);
  if (importBtn)
    importBtn.addEventListener("click", () => {
      toggleModal(importModal, true);
      status("");
    });
  const importClose = document.getElementById("importModalClose");
  if (importClose) importClose.addEventListener("click", closeModals);
  const helpClose = document.getElementById("helpModalClose");
  if (helpClose) helpClose.addEventListener("click", closeHelp);
  if (importModal)
    importModal.addEventListener("click", (e) => {
      if (e.target === importModal) closeModals();
    });
  if (helpModal)
    helpModal.addEventListener("click", (e) => {
      if (e.target === helpModal) closeHelp();
    });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (helpModal && !helpModal.hidden) closeHelp();
    else if (importModal && !importModal.hidden) closeModals();
  });
  if (helpBtn)
    helpBtn.addEventListener("click", () => toggleModal(helpModal, true));

  async function handleFiles(files) {
    try {
      let n = 0;
      for (const f of Array.from(files || []))
        n += await addImported(JSON.parse(await f.text()));
      closeModals();
    } catch (e) {
      status("导入失败：" + e.message, true);
    }
  }
  if (drop && fileInput) {
    drop.addEventListener("click", () => fileInput.click());
    ["dragenter", "dragover"].forEach((ev) =>
      drop.addEventListener(ev, (e) => {
        e.preventDefault();
        drop.classList.add("drag-over");
      }),
    );
    ["dragleave", "drop"].forEach((ev) =>
      drop.addEventListener(ev, (e) => {
        e.preventDefault();
        drop.classList.remove("drag-over");
      }),
    );
    drop.addEventListener("drop", (e) => {
      if (e.dataTransfer && e.dataTransfer.files.length)
        handleFiles(e.dataTransfer.files);
    });
  }
  if (fileInput)
    fileInput.addEventListener("change", async () => {
      await handleFiles(fileInput.files);
      fileInput.value = "";
    });
  async function importFromURL() {
    const url = ((urlInput && urlInput.value) || "").trim();
    if (!url) {
      status("请填写 JSON 文件链接", true);
      return;
    }
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error("HTTP " + r.status);
      await addImported(await r.json(), r.url);
      urlInput.value = "";
      closeModals();
    } catch (e) {
      status("链接导入失败：" + e.message + "（需目标允许跨域 CORS）", true);
    }
  }
  if (urlBtn) urlBtn.addEventListener("click", importFromURL);
  if (urlInput)
    urlInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") importFromURL();
    });

  (async () => {
    try {
      const manifestURL = new URL("exams/manifest.json", location.href);
      const r = await fetch(manifestURL.href);
      if (!r.ok)
        throw new Error("manifest.json 加载失败 (HTTP " + r.status + ")");
      const manifest = await r.json();
      const builtin = await Promise.all(
        (manifest.exams || []).map(async (m) => {
          const file = String(m.file || "");
          const isAbsolute =
            /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(file) || file.startsWith("/");
          // Bare filenames in manifest.json are relative to exams/;
          // "exams/..." and absolute URLs are relative to the page.
          const fileURL =
            !isAbsolute && !file.startsWith("exams/")
              ? new URL(file, manifestURL)
              : new URL(file, location.href);
          const res = await fetch(fileURL.href);
          if (!res.ok)
            throw new Error(
              "试卷 " + m.file + " 加载失败 (HTTP " + res.status + ")",
            );
          return normalizeExam(await res.json(), res.url)[0];
        }),
      );
      exams = builtin.filter(Boolean).concat(await loadImports());
      activeId = exams.length ? exams[0].id : null;
      render();
    } catch (e) {
      root.innerHTML =
        '<div class="section-head"><h2>试卷加载失败</h2></div><p>' +
        esc(e.message) +
        "</p>";
    }
  })();
})();
