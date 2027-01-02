import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearLocalData, localDb, type LocalPhoto, type LocalRecord } from "./localDb";
import { PULL_PAGE_SIZE, pullFromCloud, syncPendingChanges, toRecordRow } from "./sync";

// オフライン・未ログイン・送受信の失敗・ページ送り・削除待ちの場合(あさノートの sync.test.ts とそろえる。#707)。
// 送信中・取り込み中に保存し直した場合は sync.flow.test.ts。
const m = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), upload: vi.fn(), removeFiles: vi.fn(), report: vi.fn() }));
vi.mock("@note/core/platform/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: { getUser: m.getUser, getSession: vi.fn().mockResolvedValue({ data: { session: null } }) },
    from: m.from,
    storage: { from: () => ({ upload: m.upload, remove: m.removeFiles }) },
  }),
}));
vi.mock("./syncStatus", () => ({ reportSyncOutcome: m.report }));
// 同期の失敗の報告(client_errors)は非同期で送られ、前のテストの報告が次のテストの m.from に届くことがある。
// ここでは報告の中身は見ないので、送らないようにする(送る内容のテストは core の clientErrors.test.ts)。
vi.mock("@note/core/platform/clientErrors", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@note/core/platform/clientErrors")>()),
  reportClientError: vi.fn(),
}));

const makeRecord = (over: Partial<LocalRecord> = {}): LocalRecord => ({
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
  ...over,
});
const makePhoto = (over: Partial<LocalPhoto> = {}): LocalPhoto => ({
  id: "p1",
  recordId: "r1",
  blob: new Blob(["x"], { type: "image/jpeg" }),
  storagePath: "u1/r1/p1.jpg",
  userId: "u1",
  createdAt: "2026-10-05T12:00:00.000Z",
  syncStatus: "synced",
  ...over,
});
const recordRow = (over: Partial<LocalRecord> = {}) => toRecordRow(makeRecord(over), "u1");
const photoRow = (id: string) => ({ id, record_id: "r1", user_id: "u1", storage_path: `u1/r1/${id}.jpg`, created_at: "2026-10-05T12:00:00.000Z" });

type Res = { data?: unknown; error: unknown };
const ok = () => Promise.resolve({ error: null });
const failed = () => Promise.resolve({ error: new Error("failed") });

/** 表ごとの応答。指定しなければ、空・成功。 */
function tables(t: {
  upsert?: (rows: unknown) => Promise<Res>;
  records?: (from: number, to: number) => Promise<Res>;
  photos?: (from: number, to: number) => Promise<Res>;
  deleteRecords?: (column: string, ids: string[]) => Promise<Res>;
  deletePhotos?: (column: string, ids: string[]) => Promise<Res>;
}) {
  m.from.mockImplementation((table: string) => {
    const isRecords = table === "evening_records";
    const read = (isRecords ? t.records : t.photos) ?? (() => Promise.resolve({ data: [], error: null }));
    const builder = { order: () => builder, range: read };
    return { upsert: t.upsert ?? ok, insert: ok, select: () => builder, delete: () => ({ in: (isRecords ? t.deleteRecords : t.deletePhotos) ?? ok }) };
  });
}
const setOnline = (value: boolean) => Object.defineProperty(window.navigator, "onLine", { value, configurable: true });

beforeEach(async () => {
  await clearLocalData();
  vi.clearAllMocks();
  setOnline(true);
  m.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  m.upload.mockResolvedValue({ error: null });
  m.removeFiles.mockResolvedValue({ error: null });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  tables({});
});

describe.each([
  ["syncPendingChanges", syncPendingChanges],
  ["pullFromCloud", pullFromCloud],
])("%s を行わないとき", (_name, run) => {
  it("オフラインなら、クラウドに触れず、結果も報告しない", async () => {
    setOnline(false);
    await localDb.records.add(makeRecord());
    await run();
    expect(m.from).not.toHaveBeenCalled();
    expect(m.report).not.toHaveBeenCalled();
    expect((await localDb.records.get("r1"))?.syncStatus).toBe("pending");
  });

  it("未ログインなら、クラウドに触れず、結果も報告しない(失敗に数えない)", async () => {
    m.getUser.mockResolvedValue({ data: { user: null } });
    await localDb.records.add(makeRecord());
    await run();
    expect(m.from).not.toHaveBeenCalled();
    expect(m.report).not.toHaveBeenCalled();
  });

  it("途中で例外が出たら、失敗を報告する", async () => {
    m.getUser.mockRejectedValue(new Error("network down"));
    await run();
    expect(m.report).toHaveBeenCalledWith(false);
  });
});

describe("syncPendingChanges(送る)", () => {
  it("送るものが無ければ、結果を報告しない", async () => {
    await syncPendingChanges();
    expect(m.report).not.toHaveBeenCalled();
  });

  it("まとめて送れたら同期済みにし、成功を報告する", async () => {
    await localDb.records.bulkAdd([makeRecord({ id: "a" }), makeRecord({ id: "b" })]);
    const upsert = vi.fn(ok);
    tables({ upsert });
    await syncPendingChanges();
    expect(upsert).toHaveBeenCalledTimes(1);
    expect((await localDb.records.toArray()).map((r) => [r.syncStatus, r.userId])).toEqual([["synced", "u1"], ["synced", "u1"]]);
    expect(m.report).toHaveBeenCalledWith(true);
  });

  it("まとめて送れなければ1件ずつ送り、失敗した記録とその写真だけを残して、失敗を報告する", async () => {
    await localDb.records.bulkAdd([makeRecord({ id: "ok" }), makeRecord({ id: "ng" })]);
    await localDb.photos.bulkAdd([
      makePhoto({ id: "p-ok", recordId: "ok", syncStatus: "pending" }),
      makePhoto({ id: "p-ng", recordId: "ng", syncStatus: "pending" }),
    ]);
    tables({ upsert: (rows) => (Array.isArray(rows) || (rows as { id: string }).id === "ng" ? failed() : ok()) });
    await syncPendingChanges();
    expect((await localDb.records.get("ok"))?.syncStatus).toBe("synced");
    expect((await localDb.records.get("ng"))?.syncStatus).toBe("pending");
    // 親の記録がクラウドに無い写真は、まだ送らない。
    expect(m.upload.mock.calls.map((c) => c[0])).toEqual(["u1/ok/p-ok.jpg"]);
    expect((await localDb.photos.get("p-ng"))?.syncStatus).toBe("pending");
    expect(m.report).toHaveBeenCalledWith(false);
  });

  it("記録の削除は、送れたら待ちから外し、送れなければ残してやり直す", async () => {
    await localDb.pendingRecordDeletes.add({ id: "del" });
    tables({ deleteRecords: failed });
    await syncPendingChanges();
    expect(await localDb.pendingRecordDeletes.count()).toBe(1);
    expect(m.report).toHaveBeenLastCalledWith(false);

    const deleteRecords = vi.fn(ok);
    tables({ deleteRecords });
    await syncPendingChanges();
    expect(deleteRecords).toHaveBeenCalledWith("id", ["del"]);
    expect(await localDb.pendingRecordDeletes.count()).toBe(0);
    expect(m.report).toHaveBeenLastCalledWith(true);
  });

  it.each(["実体", "行"])("写真の削除は、%sを消せなければ残してやり直す", async (part) => {
    await localDb.pendingPhotoDeletes.add({ id: "p1", storagePath: "u1/r1/p1.jpg" });
    if (part === "実体") m.removeFiles.mockResolvedValueOnce({ error: new Error("failed") });
    else tables({ deletePhotos: failed });
    await syncPendingChanges();
    expect(await localDb.pendingPhotoDeletes.count()).toBe(1);
    expect(m.report).toHaveBeenLastCalledWith(false);

    tables({});
    await syncPendingChanges();
    expect(await localDb.pendingPhotoDeletes.count()).toBe(0);
    expect(m.report).toHaveBeenLastCalledWith(true);
  });

  it("親の記録が端末に無い写真は、1日たったら片づける。新しいものは残す", async () => {
    await localDb.photos.bulkAdd([
      makePhoto({ id: "old", recordId: "none", syncStatus: "pending" }),
      makePhoto({ id: "new", recordId: "none", syncStatus: "pending", createdAt: new Date().toISOString() }),
    ]);
    await syncPendingChanges();
    expect((await localDb.photos.toArray()).map((p) => p.id)).toEqual(["new"]);
    expect(m.upload).not.toHaveBeenCalled();
  });
});

describe("pullFromCloud(取り込む)", () => {
  it("クラウドの記録と写真を取り込み、成功を報告する。端末にある写真の中身は残す", async () => {
    await localDb.photos.add(makePhoto());
    tables({
      records: () => Promise.resolve({ data: [recordRow({ memo: "クラウド", childId: "c1" })], error: null }),
      photos: () => Promise.resolve({ data: [photoRow("p1"), photoRow("p2")], error: null }),
    });
    await pullFromCloud();
    expect(await localDb.records.get("r1")).toMatchObject({ memo: "クラウド", childId: "c1", syncStatus: "synced" });
    expect((await localDb.photos.get("p1"))?.blob).toBeDefined();
    expect(await localDb.photos.get("p2")).toMatchObject({ recordId: "r1", syncStatus: "synced" });
    expect(m.report).toHaveBeenCalledWith(true);
  });

  it("まだ送っていない記録は、クラウドの値で上書きせず、クラウドに無くても消さない", async () => {
    await localDb.records.bulkAdd([makeRecord({ memo: "未送信の変更" }), makeRecord({ id: "draft" })]);
    tables({ records: () => Promise.resolve({ data: [recordRow({ memo: "古い値" })], error: null }) });
    await pullFromCloud();
    expect((await localDb.records.get("r1"))?.memo).toBe("未送信の変更");
    expect(await localDb.records.get("draft")).toBeDefined();
  });

  it("削除を待っている記録・写真は、復活させない", async () => {
    await localDb.pendingRecordDeletes.add({ id: "r1" });
    await localDb.pendingPhotoDeletes.add({ id: "p1", storagePath: "u1/r1/p1.jpg" });
    tables({
      records: () => Promise.resolve({ data: [recordRow()], error: null }),
      photos: () => Promise.resolve({ data: [photoRow("p1")], error: null }),
    });
    await pullFromCloud();
    expect(await localDb.records.count()).toBe(0);
    expect(await localDb.photos.count()).toBe(0);
  });

  it("クラウドから見えなくなった同期済みの記録・写真を、端末からも消す", async () => {
    await localDb.records.add(makeRecord({ syncStatus: "synced" }));
    await localDb.photos.bulkAdd([makePhoto(), makePhoto({ id: "unsent", syncStatus: "pending" })]);
    await pullFromCloud();
    expect(await localDb.records.count()).toBe(0);
    expect((await localDb.photos.toArray()).map((p) => p.id)).toEqual(["unsent"]);
  });

  it("1ページを超える記録も全部取り込み、最後のページの記録を消さない", async () => {
    const all = Array.from({ length: PULL_PAGE_SIZE + 1 }, (_, i) => recordRow({ id: `c-${String(i).padStart(5, "0")}` }));
    const last = all[PULL_PAGE_SIZE]!.id;
    await localDb.records.add(makeRecord({ id: last, syncStatus: "synced" }));
    const records = vi.fn((from: number, to: number) => Promise.resolve({ data: all.slice(from, to + 1), error: null }));
    tables({ records });
    await pullFromCloud();
    expect(records).toHaveBeenCalledTimes(2);
    expect(await localDb.records.count()).toBe(all.length);
    expect(await localDb.records.get(last)).toBeDefined();
  });

  it.each(["記録の2ページ目", "写真"])("%sを読めなかったら、端末の記録・写真を消さず、反映もせずに、失敗を報告する", async (part) => {
    await localDb.records.add(makeRecord({ id: "keep", syncStatus: "synced" }));
    await localDb.photos.add(makePhoto({ id: "keep-photo" }));
    const page = Array.from({ length: PULL_PAGE_SIZE }, (_, i) => recordRow({ id: `c-${i}` }));
    tables(
      part === "写真"
        ? { records: () => Promise.resolve({ data: [recordRow({ id: "c-0" })], error: null }), photos: failed }
        : { records: (from) => (from === 0 ? Promise.resolve({ data: page, error: null }) : failed()) },
    );
    await pullFromCloud();
    expect((await localDb.records.toArray()).map((r) => r.id)).toEqual(["keep"]);
    expect(await localDb.photos.get("keep-photo")).toBeDefined();
    expect(m.report).toHaveBeenCalledWith(false);
  });
});
