import { beforeEach, describe, expect, it, vi } from "vitest";
import Dexie from "dexie";
import { clearLocalData, localDb, type LocalPhoto, type LocalRecord } from "./localDb";
import { isAlreadyUploaded, isDuplicateRow, pullFromCloud, syncPendingChanges, toRecordRow } from "./sync";

// 送信中・取り込み中に同じ記録を保存し直したときの扱い(あさノートの sync.test.ts と同じ不具合の横展開)。
const authGetUser = vi.fn();
const fromMock = vi.fn();
const uploadMock = vi.fn();

vi.mock("@note/core/platform/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: { getUser: authGetUser, getSession: vi.fn().mockResolvedValue({ data: { session: null } }) },
    from: fromMock,
    storage: { from: () => ({ upload: uploadMock, remove: vi.fn() }) },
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
  insertPhotos?: (row: unknown) => Promise<{ error: { code?: string; message?: string } | null }>;
}) {
  fromMock.mockImplementation((table: string) => {
    const select = table === "evening_records" ? tables.selectRecords : tables.selectPhotos;
    return {
      upsert: table === "evening_records" && tables.upsertRecords ? tables.upsertRecords : vi.fn().mockResolvedValue({ error: null }),
      insert: table === "evening_photos" && tables.insertPhotos ? tables.insertPhotos : vi.fn().mockResolvedValue({ error: null }),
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
  uploadMock.mockReset().mockResolvedValue({ error: null });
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

describe("pullFromCloud(見えなくなった記録の削除と保存の重なり)", () => {
  it("消す直前に保存し直した内容は、消さずに pending で残す(あさノートと同じ)", async () => {
    await localDb.records.add(makeRecord({ syncStatus: "synced", userId: "u1", memo: "前の内容" }));
    mockTables({});
    // 消す候補として読まれた瞬間に、画面から同じ記録が保存される。
    let saved: Promise<unknown> | undefined;
    const saveOnRead = (record: LocalRecord) => {
      saved ??= Dexie.ignoreTransaction(() =>
        localDb.records.put(makeRecord({ userId: "u1", memo: "直前に書いた内容" }))
      );
      return record;
    };
    localDb.records.hook("reading", saveOnRead);
    try {
      await pullFromCloud();
      expect(saved).toBeDefined();
      await saved;
    } finally {
      localDb.records.hook("reading").unsubscribe(saveOnRead);
    }

    expect(await localDb.records.get("r1")).toMatchObject({ memo: "直前に書いた内容", syncStatus: "pending" });
  });
});

describe("syncPendingChanges(写真のやり直し。#495)", () => {
  function makePhoto(overrides: Partial<LocalPhoto> = {}): LocalPhoto {
    return {
      id: "p1",
      recordId: "r1",
      blob: new Blob(["x"], { type: "image/jpeg" }),
      storagePath: "",
      userId: null,
      createdAt: "2026-10-05T12:00:00.000Z",
      syncStatus: "pending",
      ...overrides,
    };
  }

  it("写真の実体は上書きせずに送り、行は(更新ではなく)追加で作る", async () => {
    await localDb.records.add(makeRecord({ syncStatus: "synced", userId: "u1" }));
    await localDb.photos.add(makePhoto());
    const insertPhotos = vi.fn().mockResolvedValue({ error: null });
    mockTables({ insertPhotos });

    await syncPendingChanges();

    expect(uploadMock).toHaveBeenCalledWith("u1/r1/p1.jpg", expect.anything(), { contentType: "image/jpeg", upsert: false });
    expect(insertPhotos).toHaveBeenCalledWith(expect.objectContaining({ id: "p1", record_id: "r1", user_id: "u1", storage_path: "u1/r1/p1.jpg" }));
    expect((await localDb.photos.get("p1"))?.syncStatus).toBe("synced");
  });

  it("前回すでに送れていた実体・行(もうある)は、送れたものとして同期済みにする", async () => {
    await localDb.records.add(makeRecord({ syncStatus: "synced", userId: "u1" }));
    await localDb.photos.add(makePhoto());
    uploadMock.mockResolvedValue({ error: { statusCode: "409", message: "The resource already exists" } });
    const insertPhotos = vi.fn().mockResolvedValue({ error: { code: "23505", message: "duplicate key value violates unique constraint" } });
    mockTables({ insertPhotos });

    await syncPendingChanges();

    const local = await localDb.photos.get("p1");
    expect(local?.syncStatus).toBe("synced");
    expect(local?.storagePath).toBe("u1/r1/p1.jpg");
  });

  it("ほかの失敗では、同期済みにせず、次の同期でやり直す", async () => {
    await localDb.records.add(makeRecord({ syncStatus: "synced", userId: "u1" }));
    await localDb.photos.add(makePhoto());
    uploadMock.mockResolvedValue({ error: { statusCode: "403", message: "new row violates row-level security policy" } });
    const insertPhotos = vi.fn().mockResolvedValue({ error: null });
    mockTables({ insertPhotos });

    await syncPendingChanges();

    expect(insertPhotos).not.toHaveBeenCalled();
    expect((await localDb.photos.get("p1"))?.syncStatus).toBe("pending");

    uploadMock.mockResolvedValue({ error: null });
    insertPhotos.mockResolvedValue({ error: { code: "42501", message: "new row violates row-level security policy" } });
    await syncPendingChanges();

    expect((await localDb.photos.get("p1"))?.syncStatus).toBe("pending");
  });
});

describe("isAlreadyUploaded / isDuplicateRow", () => {
  it("もうある、だけを見分ける", () => {
    expect(isAlreadyUploaded({ statusCode: 409, message: "x" })).toBe(true);
    expect(isAlreadyUploaded({ statusCode: "400", message: "Duplicate" })).toBe(true);
    expect(isAlreadyUploaded({ statusCode: "403", message: "row-level security" })).toBe(false);
    expect(isAlreadyUploaded(null)).toBe(false);
    expect(isDuplicateRow({ code: "23505" })).toBe(true);
    expect(isDuplicateRow({ code: "42501" })).toBe(false);
    expect(isDuplicateRow(null)).toBe(false);
  });
});
