import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearLocalData, localDb, type LocalPhoto, type LocalRecord } from "./localDb";
import { pullFromCloud, syncPendingChanges, toRecordRow } from "./sync";

// 送信中・取り込み中に同じ記録を保存し直したときの扱い(あさノートの sync.test.ts と同じ不具合の横展開)。
const authGetUser = vi.fn();
const fromMock = vi.fn();

vi.mock("@note/core/platform/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: { getUser: authGetUser, getSession: vi.fn().mockResolvedValue({ data: { session: null } }) },
    from: fromMock,
    storage: { from: () => ({ upload: vi.fn().mockResolvedValue({ error: null }), remove: vi.fn() }) },
  }),
}));

vi.mock("./syncStatus", () => ({ reportSyncOutcome: vi.fn() }));

function makeRecord(overrides: Partial<LocalRecord> = {}): LocalRecord {
  return {
    id: "r1",
    recordDate: "2026-10-05",
    outcome: null,
    times: {},
    dinner: null,
    dinnerWhy: [],
    free: [],
    friend: [],
    trigger: [],
    behavior: [],
    response: [],
    responseEffect: null,
    body: [],
    memo: null,
    userId: null,
    childId: null,
    createdAt: "2026-10-05T12:00:00.000Z",
    updatedAt: "2026-10-05T12:00:00.000Z",
    syncStatus: "pending",
    ...overrides,
  };
}

type Result = { data: unknown; error: null };

function mockTables(tables: {
  upsertRecords?: (rows: unknown) => Promise<{ error: null }>;
  selectRecords?: () => Promise<Result>;
  selectPhotos?: () => Promise<Result>;
}) {
  fromMock.mockImplementation((table: string) => {
    const select = table === "evening_records" ? tables.selectRecords : tables.selectPhotos;
    return {
      upsert: table === "evening_records" && tables.upsertRecords ? tables.upsertRecords : vi.fn().mockResolvedValue({ error: null }),
      select: () => {
        const builder = {
          order: () => builder,
          range: () => (select ? select() : Promise.resolve({ data: [], error: null })),
        };
        return builder;
      },
      delete: () => ({ in: vi.fn().mockResolvedValue({ error: null }) }),
    };
  });
}

beforeEach(async () => {
  await clearLocalData();
  fromMock.mockReset();
  authGetUser.mockReset().mockResolvedValue({ data: { user: { id: "u1" } } });
  Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
});

describe("syncPendingChanges(送信中の保存)", () => {
  it("送信中に同じ記録を保存し直したら、その内容を同期済みにせず、続けて送る", async () => {
    await localDb.records.add(makeRecord({ memo: "1回目" }));
    const sentMemos: (string | null)[] = [];
    let resolveFirst!: (value: { error: null }) => void;
    const upsertRecords = vi.fn((rows: unknown) => {
      const list = (Array.isArray(rows) ? rows : [rows]) as { memo: string | null }[];
      sentMemos.push(...list.map((r) => r.memo));
      if (sentMemos.length === 1) {
        return new Promise<{ error: null }>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve({ error: null });
    });
    mockTables({ upsertRecords });

    const first = syncPendingChanges();
    await vi.waitFor(() => expect(upsertRecords).toHaveBeenCalledTimes(1));
    await localDb.records.put(makeRecord({ memo: "2回目" }));
    const second = syncPendingChanges();
    resolveFirst({ error: null });
    await Promise.all([first, second]);

    expect(sentMemos).toEqual(["1回目", "2回目"]);
    const local = await localDb.records.get("r1");
    expect(local?.memo).toBe("2回目");
    expect(local?.syncStatus).toBe("synced");
  });
});

describe("pullFromCloud(取り込み中の送信)", () => {
  it("取り込みの途中で送信した記録と写真は、古いスナップショットで消したり上書きしたりしない", async () => {
    await localDb.records.add(makeRecord({ id: "edited", memo: "古い値", syncStatus: "synced", userId: "u1" }));
    let resolveRecords!: (value: Result) => void;
    const selectRecords = vi.fn(
      () =>
        new Promise<Result>((resolve) => {
          resolveRecords = resolve;
        })
    );
    mockTables({ selectRecords, selectPhotos: () => Promise.resolve({ data: [], error: null }) });

    const pull = pullFromCloud();
    await vi.waitFor(() => expect(selectRecords).toHaveBeenCalled());
    // 取り込みがクラウドを読んだ後に、新しい記録(写真つき)と既存の記録の編集を送る。
    await localDb.records.add(makeRecord({ id: "new" }));
    await localDb.records.put(makeRecord({ id: "edited", memo: "新しい値", userId: "u1" }));
    const photo: LocalPhoto = {
      id: "p1",
      recordId: "new",
      blob: new Blob(["x"], { type: "image/jpeg" }),
      storagePath: "",
      userId: null,
      createdAt: "2026-10-05T12:00:00.000Z",
      syncStatus: "pending",
    };
    await localDb.photos.add(photo);
    await syncPendingChanges();
    resolveRecords({
      data: [{ ...toRecordRow(makeRecord({ id: "edited", memo: "古い値" }), "u1") }],
      error: null,
    });
    await pull;

    expect(await localDb.records.get("new")).toBeDefined();
    expect((await localDb.records.get("edited"))?.memo).toBe("新しい値");
    expect((await localDb.photos.get("p1"))?.blob).toBeDefined();
  });
});
