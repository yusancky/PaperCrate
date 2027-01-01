/**
 * AI Study Assistant — UI controller (direct integration, no framework, no proxy)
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
  if (typeof window.AIProviders === "undefined") return;
  const P = window.AIProviders,
    C = window.AIContext,
    S = window.AIStorage,
    M = window.AIMarkdown;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const uid = S.uid;

  const db = new S.Database("ai_study_assistant_db");
  const secure = new S.SecureKeyStorage(db);
  const store = new S.ConversationStorage(db);
  const questionMap = {};
  (window.QUESTION_DATA || []).forEach((q) => {
    questionMap[q.id] = q;
  });

  const state = {
    sidebarOpen: false,
    conversations: [],
    messages: [],
    currentConversationId: null,
    pendingConversation: null,
    providers: [],
    defaultProviderId: null,
    activeProviderId: null,
    streaming: false,
    abort: null,
    modal: null,
  };

  function ensureImages() {
    return Promise.resolve();
  }

  const selKey = "ai_study_selected_questions";
  function saveSelection(ids) {
    try {
      localStorage.setItem(selKey, JSON.stringify(ids));
    } catch (_) {}
  }
  function loadSelection() {
    try {
      return JSON.parse(localStorage.getItem(selKey) || "[]");
    } catch (_) {
      return [];
    }
  }

  /* ---------- sidebar shell ---------- */
  function buildShell() {
    const bar = $(".toolbar");
    const openBtn = document.createElement("button");
    openBtn.className = "btn";
    openBtn.id = "aiOpenBtn";
    openBtn.type = "button";
    openBtn.setAttribute("aria-expanded", "false");
    openBtn.textContent = "AI Study Assistant";
    bar.appendChild(openBtn);

    const overlay = document.createElement("div");
    overlay.className = "ai-overlay";
    overlay.id = "aiOverlay";
    document.body.appendChild(overlay);
    overlay.addEventListener("click", () => toggleSidebar(false));

    const resizer = document.createElement("div");
    resizer.className = "ai-resizer";
    resizer.id = "aiResizer";
    document.body.appendChild(resizer);

    const side = document.createElement("aside");
    side.className = "ai-sidebar";
    side.id = "aiSidebar";
    side.innerHTML = `
      <div class="ai-bar">
        <h2>AI Study Assistant</h2>
        <div class="ai-bar-actions">
          <button class="ai-icon-btn" id="aiHistoryBtn" type="button">对话历史</button>
          <button class="ai-icon-btn" id="aiSettingsBtn" type="button">配置</button>
          <button class="ai-icon-btn" id="aiCloseBtn" type="button" title="关闭" aria-label="关闭">✕</button>
        </div>
      </div>
      <div class="ai-subbar">
        <span id="aiContextBadge" class="ai-chip">关联题目 0 道</span>
        <select id="aiQuickProvider" class="ai-mini-btn" title="模型切换"></select>
        <button class="ai-mini-btn" id="aiQuickConfigBtn" type="button" hidden>去配置模型</button>
        <button class="ai-mini-btn" id="aiNewBtn" type="button">新建对话</button>
      </div>
      <div class="ai-messages" id="aiMessages"><div class="ai-empty">勾选左侧题目「选入 AI」可作为上下文。<br>在右上角「配置」设置模型配置。</div></div>
      <div class="ai-context-preview" id="aiContextPreview"></div>
      <div class="ai-input-box">
        <div class="ai-input-row">
          <textarea id="aiInput" placeholder="输入你的问题或要求…（Enter 发送，Shift+Enter 换行）"></textarea>
          <div class="ai-input-actions">
            <button class="ai-send" id="aiSendBtn" type="button">发送</button>
            <button class="ai-stop" id="aiStopBtn" type="button">停止</button>
          </div>
        </div>
      </div>
      <div class="ai-footer">
        <span id="aiStatus">BYOK · API 密钥仅存本机</span>
        <button class="ai-mini-btn" id="aiClearAllBtn" type="button">删除全部 AI 数据</button>
      </div>`;
    document.body.appendChild(side);

    const modal = document.createElement("div");
    modal.className = "ai-modal";
    modal.id = "aiModal";
    modal.innerHTML = '<div class="ai-modal-card" id="aiModalCard"></div>';
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) requestCloseModal();
    });

    const savedW = (() => {
      try {
        return Number(localStorage.getItem("ai_study_sidebar_w")) || 440;
      } catch (_) {
        return 440;
      }
    })();
    document.documentElement.style.setProperty("--ai-w", savedW + "px");

    openBtn.addEventListener("click", () => toggleSidebar());
    $("#aiCloseBtn").addEventListener("click", () => toggleSidebar(false));
    $("#aiHistoryBtn").addEventListener("click", openHistoryModal);
    $("#aiSettingsBtn").addEventListener("click", () => openSettingsModal());
    $("#aiNewBtn").addEventListener("click", async () => {
      await ensureImages();
      await createNewConversation(
        ctx.currentFingerprint(),
        ctx.currentSnapshot(),
        true,
      );
    });
    $("#aiClearAllBtn").addEventListener("click", async () => {
      if (
        !confirm("确定删除所有 AI 对话、消息和 Provider 配置？此操作不可恢复。")
      )
        return;
      stopStreaming();
      try {
        localStorage.removeItem(selKey);
      } catch (_) {}
      ctx.selected.clear();
      ctx.lastFingerprint = "";
      if (ctx.timer) {
        clearTimeout(ctx.timer);
        ctx.timer = null;
      }
      $$(".q-check").forEach((cb) => {
        cb.checked = false;
        const art = cb.closest("article.item");
        if (art) art.classList.remove("selected");
      });
      await store.deleteAll();
      state.conversations = [];
      state.messages = [];
      state.currentConversationId = null;
      state.pendingConversation = null;
      state.providers = [];
      state.defaultProviderId = null;
      state.activeProviderId = null;
      await db.put("meta", { key: "currentConversationId", value: null });
      await db.put("meta", { key: "defaultProviderId", value: null });
      renderAll();
      setStatus("已清空全部 AI 数据");
    });
    $("#aiSendBtn").addEventListener("click", sendMessage);
    $("#aiStopBtn").addEventListener("click", stopStreaming);
    $("#aiInput").addEventListener("keydown", (e) => {
      if (e.isComposing || e.keyCode === 229 || e.repeat) return;
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });
    $("#aiQuickProvider").addEventListener("change", (e) => {
      state.activeProviderId = e.target.value || null;
    });
    $("#aiQuickConfigBtn").addEventListener("click", () => openSettingsModal());
    resizer.addEventListener("mousedown", (e) => {
      e.preventDefault();
      resizer.classList.add("dragging");
      document.body.classList.add("ai-resizing");
      const move = (ev) => {
        const w = Math.max(
          320,
          Math.min(
            Math.min(760, window.innerWidth - 60),
            window.innerWidth - ev.clientX,
          ),
        );
        document.documentElement.style.setProperty("--ai-w", w + "px");
        try {
          localStorage.setItem("ai_study_sidebar_w", String(w));
        } catch (_) {}
      };
      const up = () => {
        resizer.classList.remove("dragging");
        document.body.classList.remove("ai-resizing");
        window.removeEventListener("mousemove", move);
        window.removeEventListener("mouseup", up);
      };
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", up);
    });
  }

  function toggleSidebar(force) {
    state.sidebarOpen = force == null ? !state.sidebarOpen : !!force;
    $("#aiSidebar").classList.toggle("open", state.sidebarOpen);
    document.body.classList.toggle("ai-open", state.sidebarOpen);
    $("#aiOverlay").classList.toggle(
      "open",
      state.sidebarOpen && window.innerWidth <= 720,
    );
    $("#aiResizer").style.display =
      state.sidebarOpen && window.innerWidth > 720 ? "block" : "none";
    $("#aiOpenBtn").setAttribute(
      "aria-expanded",
      state.sidebarOpen ? "true" : "false",
    );
    if (state.sidebarOpen) renderMessages();
  }
  window.addEventListener("resize", () => {
    $("#aiOverlay").classList.toggle(
      "open",
      state.sidebarOpen && window.innerWidth <= 720,
    );
    $("#aiResizer").style.display =
      state.sidebarOpen && window.innerWidth > 720 ? "block" : "none";
  });

  function setStatus(text, isErr) {
    const el = $("#aiStatus");
    el.textContent = text;
    el.style.color = isErr ? "#dc2626" : "#6b7280";
  }

  /* ---------- question checkboxes ---------- */
  function decorateQuestions() {
    $$("article.item").forEach((art) => {
      const id = art.getAttribute("data-qid");
      if (!id || !questionMap[id]) return;
      const head = $(".item-head", art);
      const wrap = document.createElement("label");
      wrap.className = "q-check-wrap";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "q-check";
      cb.dataset.qid = id;
      cb.setAttribute("aria-label", "勾选题目 " + id + " 发送给 AI");
      wrap.appendChild(cb);
      wrap.appendChild(document.createTextNode("选入 AI"));
      head.appendChild(wrap);
      cb.addEventListener("change", () => {
        art.classList.toggle("selected", cb.checked);
        ctx.toggle(id, cb.checked);
      });
    });
    const initial = loadSelection().filter((id) => questionMap[id]);
    $$(".q-check").forEach((cb) => {
      const on = initial.includes(cb.dataset.qid);
      cb.checked = on;
      cb.closest("article").classList.toggle("selected", on);
    });
  }

  function registerQuestions(list) {
    (list || []).forEach((q) => {
      if (!q || !q.id) return;
      questionMap[q.id] = q;
      if (!Array.isArray(window.QUESTION_DATA)) window.QUESTION_DATA = [];
      const i = window.QUESTION_DATA.findIndex((x) => x.id === q.id);
      if (i >= 0) window.QUESTION_DATA[i] = q;
      else window.QUESTION_DATA.push(q);
    });
  }
  function decorateArticle(art) {
    if (!art || $(".q-check", art)) return;
    const id = art.getAttribute("data-qid");
    if (!id || !questionMap[id]) return;
    const wrap = document.createElement("label");
    wrap.className = "q-check-wrap";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.className = "q-check";
    cb.dataset.qid = id;
    cb.setAttribute("aria-label", "勾选题目 " + id + " 发送给 AI");
    const on = loadSelection().includes(id);
    cb.checked = on;
    art.classList.toggle("selected", on);
    wrap.appendChild(cb);
    wrap.appendChild(document.createTextNode("选入 AI"));
    $(".item-head", art).appendChild(wrap);
    cb.addEventListener("change", () => {
      art.classList.toggle("selected", cb.checked);
      ctx.toggle(id, cb.checked);
    });
  }
  window.AIApp = { registerQuestions, decorateArticle };

  /* ---------- conversation lifecycle ---------- */
  const ctx = new C.QuestionContextManager({
    questionMap,
    debounceMs: 300,
    onChange: async ({ fingerprint, ids, snapshot, isEmpty }) => {
      await ensureImages();
      saveSelection(ids);
      renderContextBadge(snapshot);
      if (isEmpty) {
        stopStreaming();
        state.currentConversationId = null;
        state.pendingConversation = null;
        state.messages = [];
        await db.put("meta", { key: "currentConversationId", value: null });
        renderAll();
        return;
      }
      await createNewConversation(fingerprint, snapshot, false);
    },
  });

  async function createNewConversation(fingerprint, snapshot, manual) {
    stopStreaming();
    if (ctx && typeof ctx.currentSnapshot === "function")
      snapshot = ctx.currentSnapshot();
    snapshot = snapshot || [];
    const now = Date.now();
    const first = snapshot[0] || {};
    const title =
      (first.exam ? first.exam.split("·")[0].trim() + " " : "") +
      (first.number || "") +
      (snapshot.length > 1 ? " 等 " + snapshot.length + " 题" : "");
    const conv = {
      id: uid(),
      title: title.trim() || "新对话",
      questionFingerprint: fingerprint || "",
      questionSnapshot: JSON.parse(JSON.stringify(snapshot)),
      providerId: state.activeProviderId || state.defaultProviderId,
      model: (getActiveProvider() && getActiveProvider().model) || "",
      createdAt: now,
      updatedAt: now,
    };
    state.pendingConversation = conv;
    state.currentConversationId = conv.id;
    state.messages = [];
    renderAll();
    if (manual)
      setStatus(
        snapshot.length
          ? "已按当前勾选题目新建对话"
          : "已新建对话（未关联题目）",
      );
    return conv;
  }

  async function loadConversation(id) {
    const conv = await store.getConversation(id);
    if (!conv) return;
    stopStreaming();
    state.pendingConversation = null;
    state.currentConversationId = conv.id;
    state.messages = await store.listMessages(conv.id);
    await db.put("meta", { key: "currentConversationId", value: conv.id });
    // deliberately does NOT change page checkbox selection
    renderAll();
  }

  async function activeConversations() {
    const all = await store.listConversations();
    const pairs = await Promise.all(
      all.map(async (c) => ({ c, n: (await store.listMessages(c.id)).length })),
    );
    return pairs.filter((x) => x.n > 0).map((x) => x.c);
  }

  function currentConversation() {
    if (
      state.pendingConversation &&
      state.pendingConversation.id === state.currentConversationId
    )
      return state.pendingConversation;
    return (
      state.conversations.find((c) => c.id === state.currentConversationId) ||
      null
    );
  }
  function getActiveProvider() {
    const id = state.activeProviderId || state.defaultProviderId;
    return state.providers.find((p) => p.id === id) || null;
  }

  function renderContextBadge(snapshot) {
    const n = (
      snapshot ||
      (currentConversation() && currentConversation().questionSnapshot) ||
      []
    ).length;
    $("#aiContextBadge").textContent = "关联题目 " + n + " 道";
    const conv = currentConversation();
    const list = conv ? conv.questionSnapshot : snapshot || [];
    $("#aiContextPreview").innerHTML = "";
    const b = document.createElement("b");
    b.textContent = "题目上下文快照：";
    $("#aiContextPreview").appendChild(b);
    if (!list.length) {
      $("#aiContextPreview").appendChild(
        document.createTextNode("无（当前未勾选题目）"),
      );
    } else {
      $("#aiContextPreview").appendChild(
        document.createTextNode(
          list
            .map(
              (q) =>
                String(q.exam || "")
                  .split("·")[0]
                  .trim() +
                " " +
                (q.number || ""),
            )
            .join("、"),
        ),
      );
    }
  }

  function renderQuickProvider() {
    const sel = $("#aiQuickProvider");
    const cfgBtn = $("#aiQuickConfigBtn");
    const hasProviders = state.providers.length > 0;
    sel.hidden = !hasProviders;
    cfgBtn.hidden = hasProviders;
    if (!hasProviders) return;
    sel.textContent = "";
    state.providers.forEach((p) => {
      const o = document.createElement("option");
      o.value = p.id;
      o.textContent = p.name + (p.model ? " / " + p.model : " (未填模型)");
      sel.appendChild(o);
    });
    const active =
      state.activeProviderId ||
      state.defaultProviderId ||
      state.providers[0].id;
    state.activeProviderId = active;
    sel.value = active;
  }

  function makeMsgNode(m) {
    const wrap = document.createElement("div");
    wrap.className =
      "ai-msg " + m.role + (m.status === "error" ? " error" : "");
    const head = document.createElement("div");
    head.className = "ai-msg-head";
    const b = document.createElement("b");
    b.textContent = m.role === "user" ? "你" : "AI";
    head.appendChild(b);
    if (m.status === "streaming") {
      const s = document.createElement("span");
      s.textContent = "生成中…";
      head.appendChild(s);
    }
    if (m.status === "error") {
      const s = document.createElement("span");
      s.textContent = "出错";
      head.appendChild(s);
    }
    const body = document.createElement("div");
    body.className = "ai-msg-body";
    if (m.content && m.content.startsWith("[CONTEXT]")) {
      body.textContent =
        "已发送 " +
        (currentConversation()
          ? currentConversation().questionSnapshot.length
          : 0) +
        " 道勾选题目作为上下文";
    } else {
      M.renderInto(body, m.content);
    }
    const actions = document.createElement("div");
    actions.className = "ai-msg-actions";
    const copy = document.createElement("button");
    copy.type = "button";
    copy.textContent = "复制消息";
    copy.addEventListener(
      "click",
      () =>
        navigator.clipboard &&
        navigator.clipboard.writeText(
          String(m.content || "").replace(/^\[CONTEXT\][^\n]*\n?/, ""),
        ),
    );
    actions.appendChild(copy);
    wrap.appendChild(head);
    wrap.appendChild(body);
    wrap.appendChild(actions);
    return wrap;
  }

  function renderMessages() {
    const box = $("#aiMessages");
    box.textContent = "";
    if (!state.messages.length) {
      const e = document.createElement("div");
      e.className = "ai-empty";
      e.innerHTML = state.currentConversationId
        ? "已新建对话，输入问题开始提问；勾选左侧题目可作为上下文。<br>未提问不会写入对话历史。"
        : "输入问题开始提问；勾选左侧题目「选入 AI」可作为上下文。<br>请在右上角「配置」中添加模型。";
      box.appendChild(e);
      return;
    }
    state.messages.forEach((m) => box.appendChild(makeMsgNode(m)));
    box.scrollTop = box.scrollHeight;
  }

  function renderAll() {
    renderQuickProvider();
    renderContextBadge();
    renderMessages();
  }

  /* ---------- streaming chat ---------- */
  function stopStreaming() {
    if (state.abort) {
      try {
        state.abort.abort();
      } catch (_) {}
      state.abort = null;
    }
    state.streaming = false;
    const send = $("#aiSendBtn"),
      stop = $("#aiStopBtn");
    if (send) send.disabled = false;
    if (stop) stop.classList.remove("show");
  }

  async function sendMessage() {
    try {
      if (state.streaming) return;
      await ensureImages();
      const input = $("#aiInput");
      const text = input.value.trim();
      if (!text) return;
      let providerCfg = getActiveProvider();
      if (!providerCfg || !providerCfg.model) {
        setStatus("请先在「配置」中添加模型并填写 Model 与 API Key", true);
        openSettingsModal();
        return;
      }
      const secret = await secure.getSecret(providerCfg.id);
      if (!secret) {
        setStatus("该模型尚未填写 API Key，请在「配置」中保存", true);
        openSettingsModal();
        return;
      }
      providerCfg = Object.assign({}, providerCfg, { apiKey: secret });

      if (!state.currentConversationId || !currentConversation()) {
        await createNewConversation(
          ctx.currentFingerprint(),
          ctx.currentSnapshot(),
          false,
        );
      }
      const conv = currentConversation();
      if (!conv) {
        setStatus("无法创建对话，请重试", true);
        return;
      }
      const now = Date.now();
      conv.providerId = providerCfg.id;
      conv.model = providerCfg.model;
      conv.updatedAt = now;
      await store.saveConversation(conv);
      state.conversations = await store.listConversations();
      state.pendingConversation = null;
      await db.put("meta", { key: "currentConversationId", value: conv.id });
      const userMsg = {
        id: uid(),
        conversationId: conv.id,
        role: "user",
        content: text,
        status: "completed",
        createdAt: now,
      };
      const aiMsg = {
        id: uid(),
        conversationId: conv.id,
        role: "assistant",
        content: "",
        status: "streaming",
        createdAt: now + 1,
      };
      state.messages.push(userMsg, aiMsg);
      await store.saveMessage(userMsg);
      await store.saveMessage(aiMsg);
      input.value = "";
      renderMessages();

      // Build request strictly from the immutable conversation snapshot: question + answer only (text or image)
      const history = state.messages
        .filter(
          (m) =>
            m.status !== "error" && m !== aiMsg && m !== userMsg && m.content,
        )
        .map((m) => ({ role: m.role, content: m.content }));
      const messages = [
        {
          role: "system",
          content:
            "你是学习助手，请基于题目与参考答案作答，使用中文，公式请用 KaTeX 支持的 TeX 语法表示。",
        },
      ];
      messages.push.apply(messages, history);
      messages.push(C.buildRequestMessage(conv.questionSnapshot, text));

      const provider = P.createProvider(providerCfg);
      const abort = new AbortController();
      state.abort = abort;
      state.streaming = true;
      $("#aiSendBtn").disabled = true;
      $("#aiStopBtn").classList.add("show");
      setStatus("正在生成…");
      try {
        for await (const delta of provider.streamChat(
          { messages },
          abort.signal,
        )) {
          aiMsg.content += delta;
          const box = $("#aiMessages");
          const nodes = $$(".ai-msg", box);
          if (nodes.length) {
            const last = nodes[nodes.length - 1];
            const body = $(".ai-msg-body", last);
            if (body) M.renderInto(body, aiMsg.content);
            box.scrollTop = box.scrollHeight;
          }
        }
        aiMsg.status = "completed";
        setStatus("生成完成");
      } catch (err) {
        const ne = P.normalizeError(err);
        if (ne.name === "AbortError") {
          aiMsg.status = "completed";
          if (!aiMsg.content) aiMsg.content = "（已停止生成）";
          setStatus("已停止生成");
        } else {
          aiMsg.status = "error";
          if (aiMsg.content) aiMsg.content += "\n\n---\n\n⚠️ " + ne.message;
          else aiMsg.content = "⚠️ " + ne.message;
          setStatus(ne.message, true);
        }
      } finally {
        try {
          await store.saveMessage(aiMsg);
        } catch (_) {}
        state.abort = null;
        state.streaming = false;
        $("#aiSendBtn").disabled = false;
        $("#aiStopBtn").classList.remove("show");
        renderMessages();
      }
    } catch (err) {
      stopStreaming();
      setStatus("发送失败：" + P.normalizeError(err).message, true);
    }
  }

  /* ---------- modals ---------- */
  let wizard = null;
  const infoIcon =
    '<svg class="info-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M8 7.2v4" stroke-linecap="round"/><circle cx="8" cy="4.9" r=".8" fill="currentColor" stroke="none"/></svg>';
  function closeModal() {
    state.modal = null;
    $("#aiModal").classList.remove("open");
  }
  function requestCloseModal() {
    if (wizard && !confirm("确定退出吗？未保存的内容将丢失。")) return;
    wizard = null;
    closeModal();
  }
  function openModal(kind, html, isWizard) {
    state.modal = kind;
    const card = $("#aiModalCard");
    card.innerHTML = html;
    card.classList.toggle("ai-wizard-card", !!isWizard);
    $("#aiModal").classList.add("open");
  }
  function cloneWizardData(d) {
    return JSON.parse(JSON.stringify(d));
  }
  function setWizardStatus(text, isErr) {
    const st = $("#fStatus");
    if (!st) return;
    st.textContent = text;
    st.className = "ai-status" + (isErr ? " err" : "");
  }

  async function openHistoryModal() {
    state.conversations = await activeConversations();
    let html =
      '<div class="ai-modal-head"><h3>对话历史</h3><button class="ai-icon-btn" data-close type="button" aria-label="关闭">✕</button></div><div class="ai-modal-body">';
    if (!state.conversations.length)
      html +=
        '<div class="ai-empty-list">暂无对话历史，提问后会自动保存。</div>';
    state.conversations.forEach((c) => {
      html +=
        '<div class="ai-hist-item ' +
        (c.id === state.currentConversationId ? "active" : "") +
        '" data-id="' +
        c.id +
        '">' +
        '<div class="t">' +
        esc(c.title) +
        "</div>" +
        '<div class="m">' +
        (c.questionSnapshot || []).length +
        " 题 · " +
        new Date(c.updatedAt).toLocaleString() +
        "</div>" +
        '<button class="del" data-del="' +
        c.id +
        '" type="button" title="删除">✕</button></div>';
    });
    html +=
      '</div><div class="ai-modal-foot"><button class="ai-btn" data-close type="button">关闭</button></div>';
    openModal("history", html);
    $("#aiModalCard").onclick = async (e) => {
      if (e.target.hasAttribute("data-close")) {
        closeModal();
        return;
      }
      const del = e.target.getAttribute("data-del");
      if (del) {
        e.stopPropagation();
        if (!confirm("删除该对话及其所有消息？")) return;
        await store.deleteConversation(del);
        if (state.currentConversationId === del) {
          state.currentConversationId = null;
          state.pendingConversation = null;
          state.messages = [];
          await db.put("meta", { key: "currentConversationId", value: null });
        }
        state.conversations = await activeConversations();
        renderAll();
        openHistoryModal();
        return;
      }
      const item = e.target.closest(".ai-hist-item");
      if (item) {
        await loadConversation(item.dataset.id);
        closeModal();
      }
    };
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(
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
  }

  function openSettingsModal() {
    wizard = null;
    if (!state.providers.length) {
      openWizard(null);
      return;
    }
    const rows = state.providers
      .map(
        (x) =>
          '<div class="ai-provider-row' +
          (x.id === state.defaultProviderId ? " default" : "") +
          '">' +
          '<div class="ai-provider-info"><span class="name">' +
          esc(x.name) +
          "</span>" +
          '<span class="tag">' +
          esc(x.model || "未填模型") +
          "</span>" +
          (x.id === state.defaultProviderId
            ? '<span class="tag def">默认</span>'
            : "") +
          '</div><div class="ai-row-actions">' +
          (x.id === state.defaultProviderId
            ? ""
            : '<button class="ai-btn" data-def="' +
              x.id +
              '" type="button">设为默认</button>') +
          '<button class="ai-btn" data-edit="' +
          x.id +
          '" type="button">编辑</button>' +
          '<button class="ai-btn" data-dup="' +
          x.id +
          '" type="button">复制</button>' +
          '<button class="ai-btn danger" data-rm="' +
          x.id +
          '" type="button">删除</button>' +
          "</div></div>",
      )
      .join("");
    const html = `
      <div class="ai-modal-head"><h3>配置</h3><button class="ai-icon-btn" data-close type="button" aria-label="关闭">✕</button></div>
      <div class="ai-modal-body">
        <div id="aiModelListWrap">
          <div class="ai-cfg-head"><span class="ai-cfg-sec">已有配置</span><button class="ai-btn primary" data-add type="button">新增配置</button></div>
          <div class="ai-provider-list">${rows}</div>
        </div>
      </div>`;
    openModal("settings", html);
    $("#aiModalCard").onclick = async (e) => {
      if (e.target.hasAttribute("data-close")) {
        closeModal();
        return;
      }
      if (e.target.hasAttribute("data-add")) {
        openWizard(null);
        return;
      }
      const attr = (k) => e.target.getAttribute(k);
      if (attr("data-edit")) {
        openWizard(attr("data-edit"));
        return;
      }
      if (attr("data-dup")) {
        const src = state.providers.find((x) => x.id === attr("data-dup"));
        if (!src) return;
        const copy = Object.assign({}, src, {
          id: uid(),
          name: src.name + " (副本)",
        });
        const secret = await secure.getSecret(src.id);
        await db.put("providers", copy);
        await secure.setSecret(copy.id, secret);
        state.providers = await db.all("providers");
        openSettingsModal();
        return;
      }
      if (attr("data-def")) {
        state.defaultProviderId = attr("data-def");
        state.activeProviderId = state.defaultProviderId;
        await db.put("meta", {
          key: "defaultProviderId",
          value: state.defaultProviderId,
        });
        renderQuickProvider();
        openSettingsModal();
        return;
      }
      if (attr("data-rm")) {
        const id = attr("data-rm");
        if (!confirm("删除该模型配置及其密钥？")) return;
        await db.delete("providers", id);
        await secure.deleteSecret(id);
        if (state.defaultProviderId === id) state.defaultProviderId = null;
        if (state.activeProviderId === id) state.activeProviderId = null;
        state.providers = await db.all("providers");
        renderQuickProvider();
        openSettingsModal();
        return;
      }
    };
  }

  function openWizard(editId) {
    const p = editId ? state.providers.find((x) => x.id === editId) : null;
    const data = {
      name: p ? p.name : "",
      protocol: p ? p.protocol || "openai-compatible" : "openai-compatible",
      baseURL: p ? p.baseURL : "",
      apiKey: "",
      model: p ? p.model : "",
      temperature: p && p.temperature != null ? p.temperature : "",
      maxOutputTokens: p && p.maxOutputTokens != null ? p.maxOutputTokens : "",
      customHeaders:
        p && p.customHeaders ? JSON.stringify(p.customHeaders) : "",
    };
    wizard = {
      editId: p ? p.id : null,
      hasKey: !!(p && p.hasKey),
      step: p ? 2 : 1,
      presetId: null,
      data,
      s2Backup: cloneWizardData(data),
      s3Backup: cloneWizardData(data),
    };
    renderWizard();
  }

  function renderWizard() {
    if (!wizard) return;
    const d = wizard.data,
      step = wizard.step;
    let title = "",
      body = "";
    if (step === 1) {
      title = "选择预设";
      const tiles = P.PRESETS.map(
        (x) =>
          '<button class="ai-preset-tile' +
          (wizard.presetId === x.id ? " selected" : "") +
          '" data-preset="' +
          x.id +
          '" type="button">' +
          esc(x.name) +
          "</button>",
      ).join("");
      body =
        '<div class="ai-preset-grid">' +
        tiles +
        '<button class="ai-preset-tile' +
        (wizard.presetId === "blank" ? " selected" : "") +
        '" data-preset="blank" type="button">从空白开始</button></div>';
    } else if (step === 2) {
      title = "连接信息";
      body = `
        <div class="ai-field"><label>名称</label><input id="fName" value="${esc(d.name)}" placeholder="如 OpenAI ChatGPT"></div>
        <div class="ai-field"><label>协议</label><select id="fProtocol"><option value="openai-compatible">OpenAI Compatible</option><option value="anthropic">Anthropic Native</option></select></div>
        <div class="ai-field"><label>Base URL</label><input id="fBaseURL" value="${esc(d.baseURL)}" placeholder="https://api.openai.com/v1"></div>
        <div class="ai-field"><label>API Key</label><input id="fApiKey" type="password" autocomplete="off" placeholder="${wizard.hasKey ? "已保存（留空保持不变）" : "粘贴你的 API Key"}"></div>
        <div class="ai-info-note">${infoIcon}<span>API Key 经加密后存储在本地，不上传到第三方服务器。</span></div>
        <div class="ai-field"><label>Model ID</label><input id="fModel" list="aiModelList" value="${esc(d.model)}" placeholder="输入模型 ID"><datalist id="aiModelList"></datalist>
          <div class="ai-field-inline"><button class="ai-btn" id="aiFetchModels" type="button">获取模型列表</button></div>
        </div>
        <div class="ai-status" id="fStatus"></div>`;
    } else {
      title = "高级选项";
      body = `
        <div class="ai-field"><label>Temperature</label><input id="fTemp" value="${esc(d.temperature)}" placeholder="如 0.7"></div>
        <div class="ai-field"><label>Max Output Tokens</label><input id="fMaxTok" value="${esc(d.maxOutputTokens)}" placeholder="如 2048"></div>
        <div class="ai-field"><label>Custom Headers</label><textarea id="fHeaders" rows="2" placeholder='{"X-Custom":"value"}'>${esc(d.customHeaders)}</textarea></div>
        <div class="ai-status" id="fStatus"></div>`;
    }
    const nextDisabled =
      (step === 1 && !wizard.presetId) ||
      (step === 2 && !String(d.baseURL || "").trim());
    const foot =
      '<div class="ai-modal-foot ai-wizard-foot">' +
      (step > 1
        ? '<button class="ai-btn" data-prev type="button">上一步</button>'
        : "<span></span>") +
      (step < 3
        ? '<button class="ai-btn primary" data-next type="button"' +
          (nextDisabled ? " disabled" : "") +
          ">下一步</button>"
        : '<button class="ai-btn primary" data-save type="button">保存</button>') +
      "</div>";
    openModal(
      "settings",
      '<div class="ai-modal-head"><h3>配置</h3><button class="ai-icon-btn" data-close type="button" aria-label="关闭">✕</button></div>' +
        '<div class="ai-modal-body"><div class="ai-wizard-title">' +
        title +
        "</div>" +
        body +
        "</div>" +
        foot,
      true,
    );
    if (step === 2) $("#fProtocol").value = d.protocol || "openai-compatible";
    const card = $("#aiModalCard");
    card.onclick = (e) => handleWizardClick(e);
    card.oninput = (e) => handleWizardInput(e);
    card.onchange = (e) => handleWizardInput(e);
  }

  function handleWizardInput(e) {
    if (!wizard) return;
    const map = {
      fName: "name",
      fProtocol: "protocol",
      fBaseURL: "baseURL",
      fApiKey: "apiKey",
      fModel: "model",
      fTemp: "temperature",
      fMaxTok: "maxOutputTokens",
      fHeaders: "customHeaders",
    };
    if (map[e.target.id]) wizard.data[map[e.target.id]] = e.target.value;
    if (e.target.id === "fBaseURL" && wizard.step === 2) {
      const btn = $("[data-next]");
      if (btn) btn.disabled = !String(wizard.data.baseURL || "").trim();
    }
  }

  async function saveWizard() {
    const d = wizard.data;
    let headers = {};
    const raw = String(d.customHeaders || "").trim();
    if (raw) {
      try {
        headers = JSON.parse(raw);
      } catch (_) {
        throw new Error("Custom Headers 不是合法 JSON");
      }
    }
    const cfg = {
      id: wizard.editId || uid(),
      name: String(d.name || "").trim() || "Custom Provider",
      protocol: d.protocol || "openai-compatible",
      baseURL: String(d.baseURL || "").trim(),
      model: String(d.model || "").trim(),
      temperature: String(d.temperature || "").trim(),
      maxOutputTokens: String(d.maxOutputTokens || "").trim(),
      customHeaders: headers,
    };
    if (!cfg.baseURL) throw new Error("请填写 Base URL");
    const key = String(d.apiKey || "").trim();
    const old = state.providers.find((x) => x.id === cfg.id);
    cfg.hasKey = !!(old && old.hasKey);
    if (key) {
      await secure.setSecret(cfg.id, key);
      cfg.hasKey = true;
    }
    await db.put("providers", cfg);
    state.providers = await db.all("providers");
    if (!state.defaultProviderId) {
      state.defaultProviderId = cfg.id;
      state.activeProviderId = cfg.id;
      await db.put("meta", { key: "defaultProviderId", value: cfg.id });
    }
    renderQuickProvider();
    wizard = null;
    openSettingsModal();
    setStatus("配置已保存到本机");
  }

  async function handleWizardClick(e) {
    if (!wizard) return;
    if (e.target.hasAttribute("data-close")) {
      requestCloseModal();
      return;
    }
    const preset = e.target.getAttribute("data-preset");
    if (preset) {
      const p = P.PRESETS.find((x) => x.id === preset);
      wizard.presetId = preset;
      wizard.data.apiKey = "";
      if (p) {
        wizard.data.name = p.name;
        wizard.data.protocol = p.protocol || "openai-compatible";
        wizard.data.baseURL = p.baseURL || "";
      } else {
        wizard.data.name = "";
        wizard.data.protocol = "openai-compatible";
        wizard.data.baseURL = "";
        wizard.data.model = "";
      }
      wizard.s2Backup = cloneWizardData(wizard.data);
      renderWizard();
      return;
    }
    if (e.target.hasAttribute("data-prev")) {
      if (
        !confirm(
          "返回上一步会丢失本步骤填写的内容，之前步骤的数据会保留。确定返回吗？",
        )
      )
        return;
      if (wizard.step === 3) {
        wizard.data.temperature = wizard.s3Backup.temperature;
        wizard.data.maxOutputTokens = wizard.s3Backup.maxOutputTokens;
        wizard.data.customHeaders = wizard.s3Backup.customHeaders;
      } else if (wizard.step === 2) {
        wizard.data = cloneWizardData(wizard.s2Backup);
      }
      wizard.step--;
      renderWizard();
      return;
    }
    if (e.target.hasAttribute("data-next")) {
      if (wizard.step === 1 && wizard.presetId) {
        wizard.step = 2;
        renderWizard();
      } else if (wizard.step === 2) {
        if (!String(wizard.data.baseURL || "").trim()) return;
        wizard.s3Backup = cloneWizardData(wizard.data);
        wizard.step = 3;
        renderWizard();
      }
      return;
    }
    if (e.target.hasAttribute("data-save")) {
      try {
        await saveWizard();
      } catch (err) {
        setWizardStatus(err.message, true);
      }
      return;
    }
    if (e.target.id === "aiFetchModels") {
      setWizardStatus("正在获取模型列表…");
      try {
        const d = wizard.data;
        const secret =
          String(d.apiKey || "").trim() ||
          (wizard.editId ? await secure.getSecret(wizard.editId) : "");
        const list = await P.createProvider(
          Object.assign({}, d, { apiKey: secret }),
        ).fetchModels();
        const dl = $("#aiModelList");
        dl.innerHTML = "";
        list.slice(0, 300).forEach((id) => {
          const o = document.createElement("option");
          o.value = id;
          dl.appendChild(o);
        });
        setWizardStatus(
          list.length
            ? "✓ 获取到 " + list.length + " 个模型"
            : "未获取到模型，请手动填写 Model ID",
        );
      } catch (err) {
        setWizardStatus("获取失败：" + P.normalizeError(err).message, true);
      }
    }
  }

  /* ---------- boot ---------- */
  async function boot() {
    buildShell();
    decorateQuestions();
    await db.open();
    state.providers = await db.all("providers");
    state.conversations = await activeConversations();
    const cur = await db.get("meta", "currentConversationId");
    const def = await db.get("meta", "defaultProviderId");
    state.defaultProviderId =
      def && def.value && state.providers.some((p) => p.id === def.value)
        ? def.value
        : (state.providers[0] && state.providers[0].id) || null;
    state.activeProviderId = state.defaultProviderId;
    if (
      cur &&
      cur.value &&
      state.conversations.some((c) => c.id === cur.value)
    ) {
      state.currentConversationId = cur.value;
      state.messages = await store.listMessages(cur.value);
    }
    const initialIds = loadSelection().filter((id) => questionMap[id]);
    ctx.setSelected(initialIds);
    const fp = ctx.currentFingerprint();
    ctx.lastFingerprint = fp;
    const restored = fp
      ? state.conversations.find((c) => c.questionFingerprint === fp)
      : null;
    if (restored) {
      state.currentConversationId = restored.id;
      state.messages = await store.listMessages(restored.id);
      await db.put("meta", {
        key: "currentConversationId",
        value: restored.id,
      });
    } else if (fp) {
      await createNewConversation(fp, ctx.currentSnapshot(), false);
    }
    renderAll();
  }
  boot().catch((err) => setStatus("初始化失败：" + err.message, true));
})();
