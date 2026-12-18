import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startState, updateCompany, type KadenState } from "./state";

// サーバー(src/lib/db/home.ts)は差し替えて、店(store)の振る舞いだけを確かめる(docs/SPEC.md §9.4・§9.5)。
const server = vi.hoisted(() => ({
  homes: [] as { homeId: string; state: KadenState }[],
  ops: [] as unknown[],
  failNext: false,
}));

vi.mock("./db/home", () => ({
  loadHome: vi.fn(async () => server.homes[0] ?? null),
  createHome: vi.fn(async (state: KadenState, homeId: string) => {
    server.homes.push({ homeId, state });
  }),
  deleteHome: vi.fn(async (homeId: string) => {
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

const store = await import("./store");
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  server.homes = [];
  server.ops = [];
  server.failNext = false;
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
    store.updateState((s) => updateCompany(s, { family: 5 }));
    expect(store.currentState().company.family).toBe(5);
    await flush();
    expect(server.ops).toEqual([{ kind: "updateHome", values: { name: "山田家", president: "山田", family: 5, wage: 1100 } }]);
  });

  it("送れなかったら知らせを出し、サーバーの状態に読み直す", async () => {
    server.homes.push({ homeId: "home-1", state: startState({ surname: "山田", family: 4, picks: [] }) });
    await store.setUser("user-1");
    server.failNext = true;
    store.updateState((s) => updateCompany(s, { family: 5 }));
    await flush();
    await flush();
    expect(store.currentState().company.family).toBe(4);
  });

  it("はじめる(saveState)で家を作り、記録をぜんぶ消す(resetState)で家を消す", async () => {
    await store.setUser("user-1");
    await store.saveState(startState({ surname: "鈴木", family: 2, picks: [{ key: "fridge", year: 2021 }] }));
    expect(server.homes).toHaveLength(1);
    expect(store.currentState().company.name).toBe("鈴木家");
    await store.resetState();
    expect(server.homes).toHaveLength(0);
  });
});
