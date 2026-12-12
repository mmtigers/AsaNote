// @vitest-environment node
//
// あさノートの public/sw.js の動きを、Service Worker の外(vm)で確かめる(#358)。
// 不具合: 同じオリジンのものを何でもキャッシュ優先で返していたため、URL が同じまま中身が変わるもの
// (アイコン・manifest)を差し替えても、端末に反映されなかった。
// 正しい動き: /_next/static/(ファイル名にハッシュが入る)だけキャッシュ優先。それ以外はネットワーク優先で、通信できないときだけキャッシュ。
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

const SW = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../public/sw.js"), "utf8");
const ORIGIN = "https://asa.test";

type Listener = (event: unknown) => void;

// ブラウザと同じく、「/」始まりの文字列は、このオリジンの URL として扱う。
const urlOf = (request: string | { url: string }) =>
  typeof request === "string" ? (request.startsWith("/") ? `${ORIGIN}${request}` : request) : request.url;

function loadSw() {
  const listeners: Record<string, Listener> = {};
  const store = new Map<string, unknown>();
  const fetchMock = vi.fn();
  const cache = {
    addAll: async () => {},
    put: async (request: string | { url: string }, response: unknown) => {
      store.set(urlOf(request), response);
    },
    match: async (request: string | { url: string }, options?: { ignoreSearch?: boolean }) => {
      const key = urlOf(request);
      if (store.has(key)) return store.get(key);
      if (!options?.ignoreSearch) return undefined;
      const path = key.split("?")[0];
      for (const [k, v] of store) if (k.split("?")[0] === path) return v;
      return undefined;
    },
  };
  const caches = {
    open: async () => cache,
    match: (request: string | { url: string }, options?: { ignoreSearch?: boolean }) => cache.match(request, options),
    keys: async () => [],
    delete: async () => true,
  };
  const showNotification = vi.fn(async () => {});
  const self = {
    addEventListener: (type: string, listener: Listener) => {
      listeners[type] = listener;
    },
    location: { origin: ORIGIN },
    skipWaiting: () => {},
    clients: { claim: () => {} },
    registration: { showNotification },
  };
  runInNewContext(SW, { self, caches, fetch: fetchMock, URL, Promise });

  const dispatch = (type: string, event: unknown) => {
    const listener = listeners[type];
    if (!listener) throw new Error(`${type} のリスナーが登録されていません`);
    listener(event);
  };
  const fetchEvent = (path: string, init: { mode?: string; headers?: string[] } = {}) => {
    let responded: Promise<unknown> | undefined;
    const request = {
      method: "GET",
      mode: init.mode ?? "no-cors",
      url: `${ORIGIN}${path}`,
      headers: { has: (name: string) => (init.headers ?? []).includes(name) },
    };
    dispatch("fetch", { request, respondWith: (p: Promise<unknown>) => (responded = p) });
    return responded;
  };
  return { fetchEvent, fetchMock, store, dispatch, showNotification };
}

const response = (body: string) => ({ ok: true, body, clone() { return this; } });

describe("public/sw.js の取得の方針", () => {
  it("アイコン・manifest は、キャッシュに古いものがあっても、ネットワークの新しいものを返す(#358)", async () => {
    for (const path of ["/icons/icon-192.png", "/manifest.webmanifest", "/apple-touch-icon.png"]) {
      const sw = loadSw();
      sw.store.set(`${ORIGIN}${path}`, response("OLD"));
      sw.fetchMock.mockResolvedValue(response("NEW"));

      expect(await sw.fetchEvent(path), path).toMatchObject({ body: "NEW" });
      // 新しいものを、次のオフライン用にキャッシュへ入れ直す。
      expect(sw.store.get(`${ORIGIN}${path}`), path).toMatchObject({ body: "NEW" });
    }
  });

  it("アイコン・manifest は、通信できないときだけキャッシュを返す", async () => {
    const sw = loadSw();
    sw.store.set(`${ORIGIN}/manifest.webmanifest`, response("CACHED"));
    sw.fetchMock.mockRejectedValue(new Error("offline"));

    expect(await sw.fetchEvent("/manifest.webmanifest")).toMatchObject({ body: "CACHED" });
  });

  it("/_next/static/ は、ファイル名にハッシュが入るので、キャッシュ優先(通信しない)", async () => {
    const sw = loadSw();
    sw.store.set(`${ORIGIN}/_next/static/chunks/a1b2.js`, response("CACHED"));

    expect(await sw.fetchEvent("/_next/static/chunks/a1b2.js")).toMatchObject({ body: "CACHED" });
    expect(sw.fetchMock).not.toHaveBeenCalled();
  });

  it("アプリ内遷移の RSC データ(?_rsc= や RSC ヘッダ)は、Service Worker が扱わない", () => {
    const sw = loadSw();
    expect(sw.fetchEvent("/stats?_rsc=abc")).toBeUndefined();
    expect(sw.fetchEvent("/stats", { headers: ["RSC"] })).toBeUndefined();
    expect(sw.fetchMock).not.toHaveBeenCalled();
  });
});

describe("public/sw.js の圏外の画面(#425)", () => {
  const offline = (sw: ReturnType<typeof loadSw>) => sw.fetchMock.mockRejectedValue(new Error("offline"));

  it("開いたことのない /item?id=… は、同じパスで開いたことのある画面(クエリ違い)で開く", async () => {
    const sw = loadSw();
    sw.store.set(`${ORIGIN}/`, response("HOME"));
    sw.store.set(`${ORIGIN}/item?id=1`, response("ITEM-SHELL"));
    offline(sw);
    expect(await sw.fetchEvent("/item?id=2", { mode: "navigate" })).toMatchObject({ body: "ITEM-SHELL" });
  });

  it("同じパスの殻も無ければ「/」を返す", async () => {
    const sw = loadSw();
    sw.store.set(`${ORIGIN}/`, response("HOME"));
    offline(sw);
    expect(await sw.fetchEvent("/item?id=2", { mode: "navigate" })).toMatchObject({ body: "HOME" });
  });

  it("CACHE_PAGE_URLS で依頼された「/」始まりのパスの殻をキャッシュする(//ほかのサイトは対象外)", async () => {
    const sw = loadSw();
    sw.fetchMock.mockResolvedValue(response("SHELL"));
    let done: Promise<unknown> | undefined;
    sw.dispatch("message", {
      data: { type: "CACHE_PAGE_URLS", paths: ["/item", "//evil.test/x", "https://evil.test/", 1] },
      waitUntil: (p: Promise<unknown>) => (done = p),
    });
    await done;
    expect(sw.fetchMock).toHaveBeenCalledTimes(1);
    expect(sw.fetchMock).toHaveBeenCalledWith("/item");
    expect(sw.store.get(`${ORIGIN}/item`)).toMatchObject({ body: "SHELL" });
  });
});

describe("public/sw.js の Push 通知", () => {
  it("ペイロードの tag を通知へ渡す(同じ tag の前の通知を置き換える)", async () => {
    const sw = loadSw();
    let done: Promise<unknown> | undefined;
    sw.dispatch("push", {
      data: { json: () => ({ title: "連絡メモ", body: "できました", url: "/memo", tag: "liaison-memo" }) },
      waitUntil: (p: Promise<unknown>) => (done = p),
    });
    await done;
    expect(sw.showNotification).toHaveBeenCalledWith(
      "連絡メモ",
      expect.objectContaining({ body: "できました", tag: "liaison-memo", data: { url: "/memo" } })
    );
  });
});
