/**
 * AI Study Assistant — IndexedDB persistence + Web Crypto key vault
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
  root.AIStorage = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STORES = [
    "conversations",
    "messages",
    "providers",
    "meta",
    "keys",
    "secureKeys",
  ];

  class Database {
    constructor(dbName) {
      this.dbName = dbName || "ai_study_assistant_db";
      this.db = null;
      this.memory = null;
    }
    async open() {
      if (this.db) return this.db;
      if (typeof indexedDB === "undefined") {
        if (!this.memory) {
          this.memory = {};
          STORES.forEach((s) => {
            this.memory[s] = new Map();
          });
        }
        return this.memory;
      }
      return new Promise((resolve, reject) => {
        const req = indexedDB.open(this.dbName, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("conversations"))
            db.createObjectStore("conversations", { keyPath: "id" });
          if (!db.objectStoreNames.contains("messages")) {
            const s = db.createObjectStore("messages", { keyPath: "id" });
            s.createIndex("conversationId", "conversationId", {
              unique: false,
            });
          }
          if (!db.objectStoreNames.contains("providers"))
            db.createObjectStore("providers", { keyPath: "id" });
          if (!db.objectStoreNames.contains("meta"))
            db.createObjectStore("meta", { keyPath: "key" });
          if (!db.objectStoreNames.contains("keys"))
            db.createObjectStore("keys", { keyPath: "key" });
          if (!db.objectStoreNames.contains("secureKeys"))
            db.createObjectStore("secureKeys", { keyPath: "id" });
        };
        req.onsuccess = () => {
          this.db = req.result;
          resolve(this.db);
        };
        req.onerror = () => reject(req.error);
      });
    }
    async put(store, value) {
      const db = await this.open();
      if (db === this.memory) {
        this.memory[store].set(value.id || value.key, value);
        return value;
      }
      return new Promise((resolve, reject) => {
        const tx = db.transaction(store, "readwrite");
        tx.objectStore(store).put(value);
        tx.oncomplete = () => resolve(value);
        tx.onerror = () => reject(tx.error);
      });
    }
    async get(store, key) {
      const db = await this.open();
      if (db === this.memory) {
        const v = this.memory[store].get(key);
        return v !== undefined ? v : undefined;
      }
      return new Promise((resolve, reject) => {
        const tx = db.transaction(store, "readonly");
        const req = tx.objectStore(store).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    async all(store) {
      const db = await this.open();
      if (db === this.memory) return Array.from(this.memory[store].values());
      return new Promise((resolve, reject) => {
        const tx = db.transaction(store, "readonly");
        const req = tx.objectStore(store).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    }
    async delete(store, key) {
      const db = await this.open();
      if (db === this.memory) {
        this.memory[store].delete(key);
        return;
      }
      return new Promise((resolve, reject) => {
        const tx = db.transaction(store, "readwrite");
        tx.objectStore(store).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    async clearAll() {
      const db = await this.open();
      if (db === this.memory) {
        STORES.forEach((s) => this.memory[s].clear());
        return;
      }
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORES, "readwrite");
        STORES.forEach((s) => tx.objectStore(s).clear());
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
  }

  class SecureKeyStorage {
    constructor(db) {
      this.db = db;
    }
    async masterKey() {
      const existing = await this.db.get("keys", "master");
      if (existing && existing.value) return existing.value;
      if (typeof crypto === "undefined" || !crypto.subtle)
        throw new Error("当前环境不支持 Web Crypto，无法加密保存 API Key");
      const key = await crypto.subtle.generateKey(
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      );
      await this.db.put("keys", { key: "master", value: key });
      return key;
    }
    toBytes(str) {
      return new TextEncoder().encode(str);
    }
    fromBytes(buf) {
      return new TextDecoder().decode(buf);
    }
    bytesToB64(buf) {
      const arr = new Uint8Array(buf);
      let s = "";
      for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
      return btoa(s);
    }
    b64ToBytes(b64) {
      const s = atob(b64);
      const arr = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) arr[i] = s.charCodeAt(i);
      return arr;
    }
    async setSecret(id, secret) {
      if (!secret) {
        await this.db.delete("secureKeys", id);
        return;
      }
      const key = await this.masterKey();
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const enc = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        this.toBytes(secret),
      );
      await this.db.put("secureKeys", {
        id,
        iv: this.bytesToB64(iv),
        data: this.bytesToB64(enc),
      });
    }
    async getSecret(id) {
      const rec = await this.db.get("secureKeys", id);
      if (!rec) return "";
      try {
        const key = await this.masterKey();
        const dec = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: this.b64ToBytes(rec.iv) },
          key,
          this.b64ToBytes(rec.data),
        );
        return this.fromBytes(dec);
      } catch (_) {
        return "";
      }
    }
    async deleteSecret(id) {
      await this.db.delete("secureKeys", id);
    }
  }

  class ConversationStorage {
    constructor(db) {
      this.db = db;
    }
    async saveConversation(c) {
      return this.db.put("conversations", JSON.parse(JSON.stringify(c)));
    }
    async getConversation(id) {
      return this.db.get("conversations", id);
    }
    async listConversations() {
      const list = await this.db.all("conversations");
      return list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }
    async deleteConversation(id) {
      const msgs = await this.listMessages(id);
      const db = await this.db.open();
      if (db !== this.db.memory) {
        return new Promise((resolve, reject) => {
          const tx = db.transaction(["conversations", "messages"], "readwrite");
          tx.objectStore("conversations").delete(id);
          msgs.forEach((m) => tx.objectStore("messages").delete(m.id));
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      }
      await this.db.delete("conversations", id);
      for (const m of msgs) await this.db.delete("messages", m.id);
    }
    async saveMessage(m) {
      return this.db.put("messages", JSON.parse(JSON.stringify(m)));
    }
    async listMessages(conversationId) {
      const all = await this.db.all("messages");
      return all
        .filter((m) => m.conversationId === conversationId)
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
        .map((m) =>
          m.status === "streaming"
            ? Object.assign({}, m, {
                status: "completed",
                content: m.content || "（生成中断）",
              })
            : m,
        );
    }
    async deleteAll() {
      await this.db.clearAll();
    }
  }

  const uid = () =>
    "id_" +
    Date.now().toString(36) +
    "_" +
    Math.random().toString(36).slice(2, 9);

  return { Database, SecureKeyStorage, ConversationStorage, uid };
});
