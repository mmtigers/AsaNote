import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { reportClientError, fromMock, getSession } = vi.hoisted(() => ({
  reportClientError: vi.fn(),
  fromMock: vi.fn(),
  getSession: vi.fn(),
}));
vi.mock("../platform/clientErrors", () => ({ reportClientError }));
vi.mock("../platform/supabase/client", () => ({ getSupabaseClient: () => ({ from: fromMock, auth: { getSession } }) }));

import {
  applyPulledRecords,
  compareRecordCounts,
  createCloudResumePuller,
  createCoalescedRunner,
  createPushedSincePullTracker,
  createSyncFailureReporter,
  createSyncListenersRegistrar,
  fetchAllPages,
  isUnchangedSinceSent,
  PULL_PAGE_SIZE,
  pushPendingDeletes,
  pushPendingRecords,
} from "./cloudSync";

afterEach(() => vi.clearAllMocks());

// select().order().order().range() のチェーン。range の呼び出しごとに、用意したページ(またはエラー)を返す。
function pagedTable(results: { data?: unknown[]; error?: unknown }[]) {
  const ranges: [number, number][] = [];
  const orders: string[] = [];
  const builder = {
    select: vi.fn(() => builder),
    order: vi.fn((column: string) => {
      orders.push(column);
      return builder;
    }),
    range: vi.fn((from: number, to: number) => {
      ranges.push([from, to]);
      return Promise.resolve(results[ranges.length - 1] ?? { data: [], error: null });
    }),
  };
  fromMock.mockReturnValue(builder);
  return { ranges, orders };
}

const rows = (n: number, offset = 0) => Array.from({ length: n }, (_, i) => ({ id: String(offset + i) }));

describe("fetchAllPages", () => {
  it("1ページに収まれば、1回で終わる。orderBy → id の順で並べる", async () => {
    const { ranges, orders } = pagedTable([{ data: rows(3) }]);

    const result = await fetchAllPages("records", "record_date", vi.fn());

    expect(result).toHaveLength(3);
    expect(ranges).toEqual([[0, PULL_PAGE_SIZE - 1]]);
    expect(orders).toEqual(["record_date", "id"]);
    expect(fromMock).toHaveBeenCalledWith("records");
  });

  it("ちょうど1ページ分だと、空のページまで取りに行く(取り漏らさない)", async () => {
    const { ranges } = pagedTable([{ data: rows(PULL_PAGE_SIZE) }, { data: [] }]);

    const result = await fetchAllPages("records", "record_date", vi.fn());

    expect(result).toHaveLength(PULL_PAGE_SIZE);
    expect(ranges).toEqual([
      [0, PULL_PAGE_SIZE - 1],
      [PULL_PAGE_SIZE, PULL_PAGE_SIZE * 2 - 1],
    ]);
  });

  it("複数ページを順につなげる", async () => {
    pagedTable([{ data: rows(PULL_PAGE_SIZE) }, { data: rows(2, PULL_PAGE_SIZE) }]);

    const result = await fetchAllPages("records", "record_date", vi.fn());

    expect(result).toHaveLength(PULL_PAGE_SIZE + 2);
  });

  it("途中のページが失敗したら、その場所(offset)を知らせて null を返す(部分的な結果は返さない)", async () => {
    const failure = new Error("boom");
    pagedTable([{ data: rows(PULL_PAGE_SIZE) }, { error: failure }]);
    const onError = vi.fn();

    const result = await fetchAllPages("records", "record_date", onError);

    expect(result).toBeNull();
    expect(onError).toHaveBeenCalledWith(failure, PULL_PAGE_SIZE);
  });
});

describe("createSyncFailureReporter", () => {
  it("アプリ名・版・段階・件数つきで sync-failure を送る。件数が無ければ null", () => {
    const report = createSyncFailureReporter("yoru", "1.2.3");
    const failure = new Error("x");

    report("push-records-bulk", failure, 3);
    report("push-record", failure);

    expect(reportClientError).toHaveBeenNthCalledWith(1, "yoru", "sync-failure", failure, "1.2.3", { phase: "push-records-bulk", count: 3 });
    expect(reportClientError).toHaveBeenNthCalledWith(2, "yoru", "sync-failure", failure, "1.2.3", { phase: "push-record", count: null });
  });
});

describe("createCloudResumePuller", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("ログイン済み(ローカルのセッションがある)ときだけ取り込む", async () => {
    const pull = vi.fn().mockResolvedValue(undefined);
    const puller = createCloudResumePuller(pull);

    getSession.mockResolvedValue({ data: { session: null } });
    expect(await puller.pullIfStale()).toBe(false);
    expect(pull).not.toHaveBeenCalled();

    getSession.mockResolvedValue({ data: { session: { user: { id: "u" } } } });
    expect(await puller.pullIfStale()).toBe(true);
    expect(pull).toHaveBeenCalledTimes(1);
  });
});

describe("createSyncListenersRegistrar", () => {
  it("起動時に同期し、online で同期し、解除すると online を聞かなくなる", () => {
    const sync = vi.fn().mockResolvedValue(undefined);
    const stopResume = vi.fn();
    const register = createSyncListenersRegistrar(sync, { markPulled: vi.fn(), pullIfStale: vi.fn(), register: () => stopResume });

    const stop = register();
    expect(sync).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event("online"));
    expect(sync).toHaveBeenCalledTimes(2);

    stop?.();
    expect(stopResume).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("online"));
    expect(sync).toHaveBeenCalledTimes(2);
  });
});

describe("createCoalescedRunner", () => {
  it("実行中に何度呼ばれても同時には走らせず、完了後にもう一度だけ実行する", async () => {
    let active = 0;
    let maxActive = 0;
    let runs = 0;
    const gates: (() => void)[] = [];
    const runner = createCoalescedRunner(async () => {
      runs += 1;
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise<void>((resolve) => gates.push(resolve));
      active -= 1;
    });

    const first = runner();
    const second = runner();
    const third = runner();
    expect(second).toBe(third);
    gates.shift()!();
    await vi.waitFor(() => expect(runs).toBe(2));
    gates.shift()!();
    await Promise.all([first, second, third]);

    expect(runs).toBe(2);
    expect(maxActive).toBe(1);
  });

  it("再実行の最中に呼ばれた分は、さらにその次に実行する", async () => {
    let runs = 0;
    const gates: (() => void)[] = [];
    const runner = createCoalescedRunner(async () => {
      runs += 1;
      await new Promise<void>((resolve) => gates.push(resolve));
    });

    const first = runner();
    const second = runner();
    gates.shift()!();
    await vi.waitFor(() => expect(runs).toBe(2));
    const third = runner();
    expect(third).not.toBe(second);
    gates.shift()!();
    await vi.waitFor(() => expect(runs).toBe(3));
    gates.shift()!();
    await Promise.all([first, second, third]);
    expect(runs).toBe(3);
  });

  it("実行が失敗しても、予約した再実行は行う", async () => {
    let runs = 0;
    const runner = createCoalescedRunner(async () => {
      runs += 1;
      if (runs === 1) throw new Error("boom");
    });
    const first = runner();
    const second = runner();
    await expect(first).rejects.toThrow("boom");
    await second;
    expect(runs).toBe(2);
  });
});

describe("createPushedSincePullTracker / isUnchangedSinceSent", () => {
  it("取り込みの開始時に忘れ、その後に送った行だけを覚える", () => {
    const tracker = createPushedSincePullTracker();
    tracker.notePushed("a");
    tracker.resetForPull();
    expect(tracker.wasPushedDuringPull("a")).toBe(false);
    tracker.notePushed("b");
    expect(tracker.wasPushedDuringPull("b")).toBe(true);
  });

  it("送った内容と今の行が同じときだけ true", () => {
    expect(isUnchangedSinceSent({ id: "1", memo: "a" }, { id: "1", memo: "a" })).toBe(true);
    expect(isUnchangedSinceSent({ id: "1", memo: "b" }, { id: "1", memo: "a" })).toBe(false);
  });
});

describe("applyPulledRecords(#711。Dexie を使った通しのテストは、各アプリの sync のテスト)", () => {
  type Row = { id: string; syncStatus: string; memo?: string };
  async function apply(local: Row[], rows: Row[], opts: { deleting?: string[]; pushed?: string[] } = {}) {
    const store = new Map(local.map((r) => [r.id, r]));
    let inTransaction = false;
    const guard = () => expect(inTransaction).toBe(true);
    await applyPulledRecords<Row>({
      table: {
        get: async (id) => (guard(), store.get(id)),
        put: async (row) => (guard(), store.set(row.id, row)),
        bulkDelete: async (ids) => (guard(), ids.forEach((id) => store.delete(id))),
        where: () => ({ equals: (v) => ({ toArray: async () => (guard(), [...store.values()].filter((r) => r.syncStatus === v)) }) }),
      },
      transaction: async (run) => {
        inTransaction = true;
        await run();
        inTransaction = false;
      },
      rows,
      pendingDeleteIds: new Set(opts.deleting),
      wasPushedDuringPull: (id) => (opts.pushed ?? []).includes(id),
    });
    return [...store.values()].map((r) => `${r.id}:${r.memo ?? ""}`).sort();
  }
  const synced = (id: string, memo = "端末") => ({ id, syncStatus: "synced", memo });
  const cloud = (id: string) => ({ id, syncStatus: "synced", memo: "クラウド" });

  it("新しい行を足し、同期済みの行を上書きし、クラウドに無い同期済みの行を消す", async () => {
    expect(await apply([synced("a"), synced("gone")], [cloud("a"), cloud("b")])).toEqual(["a:クラウド", "b:クラウド"]);
  });

  it("未送信の行は上書きも削除もしない。削除待ちの行は復活させない", async () => {
    const pending = (id: string) => ({ id, syncStatus: "pending", memo: "未送信" });
    expect(await apply([pending("a"), pending("draft")], [cloud("a"), cloud("del")], { deleting: ["del"] })).toEqual(["a:未送信", "draft:未送信"]);
  });

  it("取り込みの開始後に送った行は、上書きも削除もしない", async () => {
    expect(await apply([synced("a"), synced("new")], [cloud("a")], { pushed: ["a", "new"] })).toEqual(["a:端末", "new:端末"]);
  });
});

describe("pushPendingRecords(#711。Dexie を使った通しのテストは、各アプリの sync のテスト)", () => {
  type Row = { id: string; syncStatus: string; memo?: string };
  const pending = (id: string): Row => ({ id, syncStatus: "pending", memo: "送る" });

  /** failing の id を含む送信だけ失敗するクラウドへ送り、端末に残った状態と呼び出しを返す。 */
  async function push(local: Row[], opts: { failing?: string[]; duringSend?: (store: Map<string, Row>) => void } = {}) {
    const store = new Map(local.map((r) => [r.id, r]));
    const sent: string[][] = [];
    const pushed: string[] = [];
    const reportFailure = vi.fn();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fromMock.mockImplementation((table: string) => ({
      upsert: async (payload: { id: string } | { id: string }[]) => {
        expect(table).toBe("cloud");
        const ids = [payload].flat().map((r) => r.id);
        sent.push(ids);
        opts.duringSend?.(store);
        return { error: ids.some((id) => opts.failing?.includes(id)) ? { message: "だめ" } : null };
      },
    }));
    let inTransaction = false;
    const result = await pushPendingRecords<Row>({
      cloudTable: "cloud",
      table: {
        get: async (id) => (expect(inTransaction).toBe(true), store.get(id)),
        where: () => ({ equals: (v) => ({ toArray: async () => [...store.values()].filter((r) => r.syncStatus === v) }) }),
      },
      transaction: async (run) => {
        inTransaction = true;
        await run();
        inTransaction = false;
      },
      toRow: ({ id }) => ({ id }),
      updateSent: async (id, changes) => (expect(inTransaction).toBe(true), store.set(id, { ...store.get(id)!, ...changes })),
      notePushed: (id) => pushed.push(id),
      reportFailure,
    });
    return { result, sent, pushed, reportFailure, left: [...store.values()].map((r) => `${r.id}:${r.syncStatus}`) };
  }

  it("送るものが無ければ、クラウドに触れない", async () => {
    const { result, sent } = await push([{ id: "a", syncStatus: "synced" }]);
    expect(result).toEqual({ hadWork: false, hadError: false });
    expect(sent).toEqual([]);
  });

  it("まとめて送れたら、全件を同期済みにする", async () => {
    const { result, sent, pushed, left } = await push([pending("a"), pending("b")]);
    expect(result).toEqual({ hadWork: true, hadError: false });
    expect(sent).toEqual([["a", "b"]]);
    expect(pushed).toEqual(["a", "b"]);
    expect(left).toEqual(["a:synced", "b:synced"]);
  });

  it("まとめて送れなければ1件ずつ送り、送れなかった記録だけを残す", async () => {
    const { result, sent, pushed, left, reportFailure } = await push([pending("a"), pending("b"), pending("c")], { failing: ["b"] });
    expect(result).toEqual({ hadWork: true, hadError: true });
    expect(sent).toEqual([["a", "b", "c"], ["a"], ["b"], ["c"]]);
    expect(pushed).toEqual(["a", "c"]);
    expect(left).toEqual(["a:synced", "b:pending", "c:synced"]);
    expect(reportFailure.mock.calls.map(([phase]) => phase)).toEqual(["push-records-bulk", "push-record"]);
  });

  it("送信中に保存し直した記録は、未送信のまま残す。消した記録は作り直さない", async () => {
    const { left, pushed } = await push([pending("a"), pending("b")], {
      duringSend: (store) => {
        store.set("a", { ...pending("a"), memo: "保存し直した" });
        store.delete("b");
      },
    });
    expect(left).toEqual(["a:pending"]);
    expect(pushed).toEqual(["a"]);
  });
});

describe("pushPendingDeletes(#711)", () => {
  function setup(ids: string[], error: unknown = null) {
    const inFilter = vi.fn(async () => ({ error }));
    fromMock.mockReturnValue({ delete: () => ({ in: inFilter }) });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const bulkDelete = vi.fn(async () => {});
    const reportFailure = vi.fn();
    const run = () =>
      pushPendingDeletes({ cloudTable: "cloud", pendingDeletes: { toArray: async () => ids.map((id) => ({ id })), bulkDelete }, reportFailure });
    return { run, inFilter, bulkDelete, reportFailure };
  }

  it("削除待ちが無ければ、クラウドに触れない", async () => {
    const { run } = setup([]);
    expect(await run()).toEqual({ hadWork: false, hadError: false });
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("消せたら、削除待ちから外す", async () => {
    const { run, inFilter, bulkDelete } = setup(["a", "b"]);
    expect(await run()).toEqual({ hadWork: true, hadError: false });
    expect(inFilter).toHaveBeenCalledWith("id", ["a", "b"]);
    expect(bulkDelete).toHaveBeenCalledWith(["a", "b"]);
  });

  it("消せなければ、削除待ちに残して失敗を返す", async () => {
    const { run, bulkDelete, reportFailure } = setup(["a"], { message: "だめ" });
    expect(await run()).toEqual({ hadWork: true, hadError: true });
    expect(bulkDelete).not.toHaveBeenCalled();
    expect(reportFailure).toHaveBeenCalledWith("push-deletes", { message: "だめ" }, 1);
  });
});

describe("compareRecordCounts(#715)", () => {
  const steps: string[] = [];
  const input = {
    table: "records",
    push: async () => void steps.push("push"),
    pull: async () => void steps.push("pull"),
    countLocal: async () => 3,
    countUnsent: async () => 1,
  };
  const cloudCount = (res: { count: number | null; error: unknown }) =>
    fromMock.mockReturnValue({
      select: (_columns: string, options: unknown) => {
        steps.push("count");
        expect(options).toEqual({ count: "exact", head: true });
        return Promise.resolve(res);
      },
    });

  it("送る・取り込むのあとで、両方を数える", async () => {
    steps.length = 0;
    cloudCount({ count: 4, error: null });
    expect(await compareRecordCounts(input)).toEqual({ local: 3, cloud: 4, unsent: 1 });
    expect(steps).toEqual(["push", "pull", "count"]);
  });

  it("クラウドの件数が分からなければ投げる(0件として扱わない)", async () => {
    cloudCount({ count: null, error: new Error("denied") });
    await expect(compareRecordCounts(input)).rejects.toThrow("denied");
    cloudCount({ count: null, error: null });
    await expect(compareRecordCounts(input)).rejects.toThrow("件数を確かめられませんでした");
  });
});
