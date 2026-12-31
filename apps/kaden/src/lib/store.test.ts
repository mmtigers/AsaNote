import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startState, updateCompany, type KadenState } from "./state";

// サーバー(src/lib/db/home.ts)は差し替えて、店(store)の振る舞いだけを確かめる(docs/SPEC.md §9.4・§9.5)。
const server = vi.hoisted(() => ({
  homes: [] as { homeId: string; state: KadenState }[],
  ops: [] as unknown[],
  failNext: false,
  /** 家の行は入れたあと、家電・できごとを送る途中で失敗する。 */
  failCreate: false,
  /** この家を消そうとすると失敗する。 */
  failDelete: new Set<string>(),
  /** どの家を消そうとしても失敗する。 */
  failAllDeletes: false,
  removedFiles: [] as string[][],
}));

vi.mock("./db/home", () => ({
  // いちばん先に作られた家を読む(db/home.ts の loadHome と同じ)。
  loadHome: vi.fn(async () => server.homes[0] ?? null),
  createHome: vi.fn(async (state: KadenState, homeId: string) => {
    server.homes.push({ homeId, state: { ...state, emps: [], events: [], photos: [] } });
    if (server.failCreate) throw new Error("network down");
    server.homes[server.homes.length - 1] = { homeId, state };
  }),
  deleteHome: vi.fn(async (homeId: string) => {
    if (server.failAllDeletes || server.failDelete.has(homeId)) throw new Error("delete failed");
    server.homes = server.homes.filter((h) => h.homeId !== homeId);
  }),
  applyOps: vi.fn(async (_homeId: string, ops: unknown[]) => {
    if (server.failNext) {
      server.failNext = false;
      throw new Error("network down");
    }
    server.ops.push(...ops);
  }),
}));

vi.mock("./db/photos", () => ({
  photoPath: (userId: string, eventId: string, photoId: string) => `${userId}/${eventId}/${photoId}.jpg`,
  uploadPhoto: vi.fn(async () => undefined),
  removePhotoFiles: vi.fn(async (paths: readonly string[]) => {
    server.removedFiles.push([...paths]);
  }),
}));

const store = await import("./store");
const db = await import("./db/home");
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  server.homes = [];
  server.ops = [];
  server.failNext = false;
  server.failCreate = false;
  server.failDelete = new Set();
  server.failAllDeletes = false;
  server.removedFiles = [];
  store.resetStoreForTest();
  window.localStorage.clear();
});
afterEach(() => vi.clearAllMocks());

function localRecords(): KadenState {
  return startState({ surname: "佐藤", family: 3, picks: [{ key: "washer", year: 2020 }] }, () => `old${Math.random()}`);
}

describe("ログインと読み込み", () => {
  it("未ログインなら signedOut", async () => {
    await store.setUser(null);
    expect(store.useKadenStatus).toBeTypeOf("function");
    const { loadHome } = await import("./db/home");
    expect(loadHome).not.toHaveBeenCalled();
  });

  it("家が無く、端末にも記録が無ければ empty(はじめるを出す)", async () => {
    await store.setUser("user-1");
    expect(server.homes).toHaveLength(0);
    expect(() => store.currentState()).toThrow();
  });

  it("家が無く、端末に前の記録があれば、家電だけ取り込む。端末の記録は消さない", async () => {
    window.localStorage.setItem(store.STATE_KEY, JSON.stringify(localRecords()));
    await store.setUser("user-1");
    expect(server.homes).toHaveLength(1);
    expect(server.homes[0]!.state.company.name).toBe("佐藤家");
    expect(store.currentState().emps[0]!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(window.localStorage.getItem(store.STATE_KEY)).not.toBeNull();
    expect(store.leftoverLocalRecords()?.company.name).toBe("佐藤家");
  });

  it("家電が無い端末の記録は取り込まない", async () => {
    window.localStorage.setItem(store.STATE_KEY, JSON.stringify(startState({ surname: "佐藤", family: 3, picks: [] })));
    await store.setUser("user-1");
    expect(server.homes).toHaveLength(0);
  });

  it("家族の家がすでにあれば取り込まず、端末の記録は残す(書き出せる)", async () => {
    server.homes.push({ homeId: "home-family", state: startState({ surname: "山田", family: 4, picks: [] }) });
    window.localStorage.setItem(store.STATE_KEY, JSON.stringify(localRecords()));
    await store.setUser("user-1");
    expect(server.homes).toHaveLength(1);
    expect(store.currentState().company.name).toBe("山田家");
    expect(store.leftoverLocalRecords()?.company.name).toBe("佐藤家");
  });
});

describe("書き込み", () => {
  it("操作はすぐ画面に出し、変わった行をサーバーへ送る", async () => {
    server.homes.push({ homeId: "home-1", state: startState({ surname: "山田", family: 4, picks: [] }) });
    await store.setUser("user-1");
    const saving = store.updateState((s) => updateCompany(s, { family: 5 }));
    expect(store.currentState().company.family).toBe(5);
    expect(await saving).toBe(true);
    expect(server.ops).toEqual([{ kind: "updateHome", values: { name: "山田家", president: "山田", family: 5, wage: 1100 } }]);
  });

  it("送れなかったら知らせを出し、サーバーの状態に読み直す", async () => {
    server.homes.push({ homeId: "home-1", state: startState({ surname: "山田", family: 4, picks: [] }) });
    await store.setUser("user-1");
    server.failNext = true;
    expect(await store.updateState((s) => updateCompany(s, { family: 5 }), "消せませんでした")).toBe(false);
    expect(store.currentState().company.family).toBe(4);
    expect(store.getNoticeForTest()).toContain("消せませんでした");
  });

  // 列はメモリの中だけにあるので、送り終える前に閉じると操作は残らない(#708)。
  it("送り終えるまで結果を返さず、その間に閉じようとしたら確認を出す。送り終えたら(失敗しても)出さない(#708)", async () => {
    const closing = () => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    server.homes.push({ homeId: "home-1", state: startState({ surname: "山田", family: 4, picks: [] }) });
    await store.setUser("user-1");
    expect(closing()).toBe(false);

    let finish: (ok: boolean) => void = () => undefined;
    const held = async () => {
      if (!(await new Promise<boolean>((r) => (finish = r)))) throw new Error("network down");
    };
    vi.mocked(db.applyOps).mockImplementationOnce(held).mockImplementationOnce(held);
    const settled = vi.fn();
    const first = store.updateState((s) => updateCompany(s, { family: 5 })).finally(settled);
    const second = store.updateState((s) => updateCompany(s, { family: 6 }));
    await flush();
    expect(settled).not.toHaveBeenCalled();
    expect(closing()).toBe(true);
    finish(true);
    expect(await first).toBe(true);
    expect(closing()).toBe(true); // 2件目がまだ残っている
    await flush();
    finish(false);
    expect(await second).toBe(false);
    await flush();
    expect(closing()).toBe(false);
  });

  it("commitState は、サーバーへの書き込みが終わってから ok を返す(#588)", async () => {
    server.homes.push({ homeId: "home-1", state: startState({ surname: "山田", family: 4, picks: [] }) });
    await store.setUser("user-1");
    let releaseWrite: () => void = () => undefined;
    vi.mocked(db.applyOps).mockImplementationOnce(async (_id, ops) => {
      await new Promise<void>((r) => (releaseWrite = r));
      server.ops.push(...ops);
    });
    let settled = false;
    const saving = store.commitState((s) => updateCompany(s, { family: 5 })).then((r) => {
      settled = true;
      return r;
    });
    expect(store.currentState().company.family).toBe(5);
    await flush();
    expect(settled).toBe(false);
    releaseWrite();
    expect(await saving).toEqual({ ok: true });
    expect(server.ops).toHaveLength(1);
  });

  it("commitState は、送れなかったら失敗の理由を返し、サーバーの状態に読み直す。画面の上の帯は出さない(#588)", async () => {
    server.homes.push({ homeId: "home-1", state: startState({ surname: "山田", family: 4, picks: [] }) });
    await store.setUser("user-1");
    server.failNext = true;
    const r = await store.commitState((s) => updateCompany(s, { family: 5 }));
    expect(r.ok).toBe(false);
    expect(r.ok ? "" : r.message).toContain("保存できませんでした");
    expect(store.currentState().company.family).toBe(4);
    expect(store.getNoticeForTest()).toBeNull();
  });

  it("はじめる(saveState)で家を作り、記録をぜんぶ消す(resetState)で家を消す", async () => {
    await store.setUser("user-1");
    expect(await store.saveState(startState({ surname: "鈴木", family: 2, picks: [{ key: "fridge", year: 2021 }] }))).toEqual({ ok: true });
    expect(server.homes).toHaveLength(1);
    expect(store.currentState().company.name).toBe("鈴木家");
    await store.resetState();
    expect(server.homes).toHaveLength(0);
  });
});

// 読み込み(今の家を置き換える)は、新しい家を作り切ってから古い家を消す。途中で失敗しても古い家を残す(#483)。
describe("読み込み(saveState で今の家を置き換える)", () => {
  const OWN_PHOTO = "user-1/ev-1/ph-1.jpg";
  const FAMILY_PHOTO = "user-2/ev-1/ph-2.jpg";

  async function withOldHome() {
    const old = startState({ surname: "山田", family: 4, picks: [{ key: "fridge", year: 2018 }] });
    old.photos = [
      { id: "ph-1", event: "ev-1", path: OWN_PHOTO },
      { id: "ph-2", event: "ev-1", path: FAMILY_PHOTO },
    ];
    server.homes.push({ homeId: "home-old", state: old });
    await store.setUser("user-1");
  }
  const imported = () => startState({ surname: "鈴木", family: 2, picks: [{ key: "washer", year: 2022 }] });

  it("新しい家を作り切ってから古い家を消し、古い家の写真のうち自分のものを消す", async () => {
    await withOldHome();
    const saving = store.saveState(imported());
    // 保存し終えるまで、画面は前の家のまま(置き換えたように見せない)。
    expect(store.currentState().company.name).toBe("山田家");
    expect(await saving).toEqual({ ok: true });
    expect(server.homes.map((h) => h.state.company.name)).toEqual(["鈴木家"]);
    expect(store.currentState().company.name).toBe("鈴木家");
    expect(vi.mocked(db.createHome).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(db.deleteHome).mock.invocationCallOrder[0]!);
    expect(db.deleteHome).toHaveBeenCalledWith("home-old");
    // 家族が送った写真は、行が消えたあとは消せない(Storage の権限)ので、自分のフォルダのものだけ。
    expect(server.removedFiles).toEqual([[OWN_PHOTO]]);
  });

  it("新しい家を作る途中で失敗したら、作りかけの家を消し、古い家を残す", async () => {
    await withOldHome();
    server.failCreate = true;
    const r = await store.saveState(imported(), "読み込めませんでした");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toContain("読み込めませんでした");
    expect(server.homes.map((h) => h.homeId)).toEqual(["home-old"]);
    expect(db.deleteHome).not.toHaveBeenCalledWith("home-old");
    expect(store.currentState().company.name).toBe("山田家");
    expect(store.currentState().photos).toHaveLength(2);
    expect(server.removedFiles).toEqual([]);
  });

  it("古い家を消せなかったら、新しい家を消して元に戻す", async () => {
    await withOldHome();
    server.failDelete.add("home-old");
    const r = await store.saveState(imported());
    expect(r.ok).toBe(false);
    expect(server.homes.map((h) => h.homeId)).toEqual(["home-old"]);
    expect(store.currentState().company.name).toBe("山田家");
    expect(server.removedFiles).toEqual([]);
  });

  it("元に戻すのにも失敗したときも、先に作られた古い家が見える", async () => {
    await withOldHome();
    server.failAllDeletes = true;
    const r = await store.saveState(imported());
    expect(r.ok).toBe(false);
    expect(server.homes[0]!.homeId).toBe("home-old");
    expect(store.currentState().company.name).toBe("山田家");
  });

  it("はじめるで、家を作る途中で失敗したら、作りかけの家を消して、はじめるのまま", async () => {
    await store.setUser("user-1");
    server.failCreate = true;
    const r = await store.saveState(imported());
    expect(r.ok).toBe(false);
    expect(server.homes).toHaveLength(0);
    expect(() => store.currentState()).toThrow();
  });
});

describe("記録をぜんぶ消す(resetState)", () => {
  it("家を消せたら、写真の実体のうち自分のものを消す(#492)", async () => {
    const old = startState({ surname: "山田", family: 4, picks: [] });
    old.photos = [
      { id: "ph-1", event: "ev-1", path: "user-1/ev-1/ph-1.jpg" },
      { id: "ph-2", event: "ev-1", path: "user-2/ev-1/ph-2.jpg" },
    ];
    server.homes.push({ homeId: "home-1", state: old });
    await store.setUser("user-1");
    await store.resetState();
    expect(server.homes).toHaveLength(0);
    expect(server.removedFiles).toEqual([["user-1/ev-1/ph-1.jpg"]]);
  });

  it("家を消せなかったら、写真は消さず、家を読み直す", async () => {
    const old = startState({ surname: "山田", family: 4, picks: [] });
    old.photos = [{ id: "ph-1", event: "ev-1", path: "user-1/ev-1/ph-1.jpg" }];
    server.homes.push({ homeId: "home-1", state: old });
    await store.setUser("user-1");
    server.failDelete.add("home-1");
    await store.resetState();
    expect(server.removedFiles).toEqual([]);
    expect(store.currentState().company.name).toBe("山田家");
  });
});
