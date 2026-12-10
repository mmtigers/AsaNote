import { beforeEach, describe, expect, it, vi } from "vitest";

// IndexedDB の代わりに、箱ごとの Map で動かす。
const stores = vi.hoisted(() => ({ cache: new Map<string, unknown>(), thumbs: new Map<string, unknown>() }));
vi.mock("@/lib/localDb", () => ({
  runInStore: async (name: "cache" | "thumbs", _mode: string, action: (s: unknown) => { result?: unknown }) => {
    const map = stores[name];
    const fake = {
      put: (value: unknown, key: string) => (map.set(key, value), {}),
      get: (key: string) => ({ result: map.get(key) }),
      delete: (key: string) => (map.delete(key), {}),
      getAllKeys: () => ({ result: [...map.keys()] }),
      clear: () => (map.clear(), {}),
    };
    return (action(fake) as { result?: unknown }).result;
  },
}));
const resize = vi.hoisted(() => vi.fn());
vi.mock("@/lib/image/resize", () => ({ resizeToJpeg: resize }));

import { THUMB_EDGE, clearOfflineCache, loadCached, loadCachedThumbUrls, saveCached, syncCachedThumbs } from "./offlineCache";

beforeEach(() => {
  stores.cache.clear();
  stores.thumbs.clear();
  resize.mockReset();
  resize.mockImplementation(async () => ({ blob: new Blob(["thumb"]), width: 1, height: 1 }));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("saveCached / loadCached", () => {
  it("利用者ごとに分けて残す。無ければ null", async () => {
    await saveCached("profiles", "u1", []);
    await saveCached("dreams", "u1", { dreams: [], members: [] });
    expect(await loadCached("profiles", "u1")).toEqual([]);
    expect(await loadCached("dreams", "u1")).toEqual({ dreams: [], members: [] });
    expect(await loadCached("dreams", "u2")).toBeNull();
    expect(await loadCached("extras", "u1")).toBeNull();
  });
});

describe("syncCachedThumbs", () => {
  const ok = () => ({ ok: true, blob: async () => new Blob(["big"]) }) as unknown as Response;

  it("まだ無い写真だけ取って縮め、無くなった写真の控えは消す", async () => {
    stores.thumbs.set("old", new Blob(["x"]));
    stores.thumbs.set("keep", new Blob(["y"]));
    const fetchImpl = vi.fn(async () => ok());
    await syncCachedThumbs(
      new Map([
        ["keep", "https://x/keep"],
        ["new", "https://x/new"],
      ]),
      fetchImpl as unknown as typeof fetch,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith("https://x/new");
    expect(resize).toHaveBeenCalledWith(expect.any(Blob), THUMB_EDGE);
    expect([...stores.thumbs.keys()].sort()).toEqual(["keep", "new"]);
  });

  it("1枚取れなくても、ほかの写真は続ける", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith("bad")) throw new TypeError("Failed to fetch");
      return ok();
    });
    await syncCachedThumbs(
      new Map([
        ["bad", "https://x/bad"],
        ["good", "https://x/good"],
        ["notok", "https://x/notok"],
      ]),
      fetchImpl as unknown as typeof fetch,
    );
    expect([...stores.thumbs.keys()]).toEqual(["good", "notok"]);
  });

  it("応答が失敗のときは控えを作らない", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false }) as Response);
    await syncCachedThumbs(new Map([["a", "https://x/a"]]), fetchImpl as unknown as typeof fetch);
    expect(stores.thumbs.size).toBe(0);
  });
});

describe("loadCachedThumbUrls", () => {
  it("残してある写真だけ、blob: の URL にする", async () => {
    stores.thumbs.set("a", new Blob(["a"]));
    const create = vi.fn(() => "blob:a");
    vi.stubGlobal("URL", { ...URL, createObjectURL: create });
    const urls = await loadCachedThumbUrls(["a", "b"]);
    expect([...urls.entries()]).toEqual([["a", "blob:a"]]);
    vi.unstubAllGlobals();
  });
});

describe("clearOfflineCache", () => {
  it("控えとサムネイルをすべて消す", async () => {
    await saveCached("profiles", "u1", []);
    stores.thumbs.set("a", new Blob(["a"]));
    await clearOfflineCache();
    expect(stores.cache.size).toBe(0);
    expect(stores.thumbs.size).toBe(0);
  });
});
