// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_ATTEMPTS,
  MAX_ROWS_PER_RUN,
  MIN_AGE_MS,
  STORAGE_BATCH,
  STORAGE_REFERENCES,
  runStorageCleanup,
  type CleanupQueueRow,
  type StorageCleanupStore,
} from "./storageCleanupHandler";

const NOW = new Date("2026-12-19T03:00:00Z");

interface QueueEntry extends CleanupQueueRow {
  createdAt: string;
}

interface FakeOptions {
  /** 表・列ごとに、まだ使われているパス(`<表>.<列>` → パス)。 */
  referenced?: Record<string, string[]>;
  /** Storage にあるファイル(`<バケット>/<パス>`)。消すと無くなる。 */
  objects?: string[];
}

// 消す予定の表と Storage を配列で持つ、最小の偽物。due の絞り込み・並び順は、index.ts の問い合わせと同じにする。
function fakeStore(queue: QueueEntry[], options: FakeOptions = {}) {
  const referenced = options.referenced ?? {};
  const objects = new Set(options.objects ?? []);
  const calls: string[] = [];
  const store: StorageCleanupStore = {
    due: vi.fn(async ({ before, maxAttempts, limit }) => {
      calls.push("due");
      return queue
        .filter((row) => row.createdAt <= before && row.attempts < maxAttempts)
        .sort((a, b) => a.attempts - b.attempts || a.createdAt.localeCompare(b.createdAt))
        .slice(0, limit)
        .map(({ id, bucket, path, attempts }) => ({ id, bucket, path, attempts }));
    }),
    referencedPaths: vi.fn(async (table: string, column: string, paths: string[]) => {
      calls.push(`referenced:${table}.${column}`);
      const used = new Set(referenced[`${table}.${column}`] ?? []);
      return paths.filter((p) => used.has(p));
    }),
    removeObjects: vi.fn(async (bucket: string, paths: string[]) => {
      calls.push(`remove:${bucket}:${paths.length}`);
      for (const p of paths) objects.delete(`${bucket}/${p}`);
    }),
    dequeue: vi.fn(async (ids: string[]) => {
      calls.push(`dequeue:${ids.length}`);
      const drop = new Set(ids);
      for (let i = queue.length - 1; i >= 0; i--) if (drop.has(queue[i]!.id)) queue.splice(i, 1);
    }),
    markFailed: vi.fn(async (rows: CleanupQueueRow[]) => {
      calls.push(`failed:${rows.length}`);
      for (const row of rows) {
        const entry = queue.find((q) => q.id === row.id);
        if (entry) entry.attempts = row.attempts + 1;
      }
    }),
  };
  return { store, calls, objects, queue };
}

const old = (minutes = 0) => new Date(NOW.getTime() - MIN_AGE_MS - minutes * 60 * 1000).toISOString();
const entry = (id: string, bucket: string, path: string, createdAt = old(), attempts = 0): QueueEntry => ({ id, bucket, path, attempts, createdAt });

describe("runStorageCleanup(写真の実体の後片づけ。#492)", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("家族が付けた写真も、行が消えていれば Storage から消し、予定から外す", async () => {
    const { store, objects, queue } = fakeStore(
      [entry("q1", "osake-labels", "mom/d1/t1.jpg"), entry("q2", "osake-labels", "dad/d1/t2.jpg")],
      { objects: ["osake-labels/mom/d1/t1.jpg", "osake-labels/dad/d1/t2.jpg"] },
    );
    const result = await runStorageCleanup(store, NOW);
    expect(result).toEqual({ status: 200, body: { checked: 2, removed: 2, inUse: 0, failed: 0, unknownBucket: 0 } });
    expect(objects.size).toBe(0);
    expect(queue).toEqual([]);
  });

  it("登録から1時間たっていないものは、まだ消さない(ほかの端末がまだ表示しているかもしれない)", async () => {
    const recent = new Date(NOW.getTime() - MIN_AGE_MS + 60 * 1000).toISOString();
    const { store, objects, queue } = fakeStore([entry("q1", "tabi-photos", "mom/p/v/x.jpg", recent)], { objects: ["tabi-photos/mom/p/v/x.jpg"] });
    const result = await runStorageCleanup(store, NOW);
    expect(result.body).toMatchObject({ checked: 0, removed: 0 });
    expect(objects.size).toBe(1);
    expect(queue).toHaveLength(1);
    expect(vi.mocked(store.due).mock.calls[0]?.[0]).toEqual({ before: old(), maxAttempts: MAX_ATTEMPTS, limit: MAX_ROWS_PER_RUN });
  });

  it("同じパスの行が後から作られていたら、ファイルは消さずに予定からだけ外す", async () => {
    const { store, objects, queue, calls } = fakeStore(
      [entry("q1", "kaden-photos", "mom/e1/a.jpg"), entry("q2", "kaden-photos", "mom/e1/b.jpg")],
      { referenced: { "kaden_event_photos.path": ["mom/e1/a.jpg"] }, objects: ["kaden-photos/mom/e1/a.jpg", "kaden-photos/mom/e1/b.jpg"] },
    );
    const result = await runStorageCleanup(store, NOW);
    expect(result.body).toMatchObject({ removed: 1, inUse: 1, failed: 0 });
    expect([...objects]).toEqual(["kaden-photos/mom/e1/a.jpg"]);
    expect(queue).toEqual([]);
    expect(calls).toContain("remove:kaden-photos:1");
  });

  it("使われているかは、そのバケットを使う全部の表・列で確かめる(かざるノートの本体・サムネイル・補足の写真)", async () => {
    const { store, objects } = fakeStore(
      [entry("q1", "sakuhin-works", "mom/w1.jpg"), entry("q2", "sakuhin-works", "mom/w1_thumb.jpg"), entry("q3", "sakuhin-works", "mom/x_extra.jpg")],
      {
        referenced: { "sakuhin_works.thumb_path": ["mom/w1_thumb.jpg"], "sakuhin_work_photos.image_path": ["mom/x_extra.jpg"] },
        objects: ["sakuhin-works/mom/w1.jpg", "sakuhin-works/mom/w1_thumb.jpg", "sakuhin-works/mom/x_extra.jpg"],
      },
    );
    await runStorageCleanup(store, NOW);
    expect(vi.mocked(store.referencedPaths).mock.calls.map(([t, c]) => `${t}.${c}`)).toEqual([
      "sakuhin_works.image_path",
      "sakuhin_works.thumb_path",
      "sakuhin_work_photos.image_path",
    ]);
    expect([...objects].sort()).toEqual(["sakuhin-works/mom/w1_thumb.jpg", "sakuhin-works/mom/x_extra.jpg"]);
  });

  it("バケットごとに分けて、多ければ分けて消す", async () => {
    const many = Array.from({ length: STORAGE_BATCH + 1 }, (_, i) => entry(`g${i}`, "gohan-photos", `mom/r/${i}.jpg`));
    const { store, calls } = fakeStore([...many, entry("c1", "child-avatars", "dad/c-1.jpg")]);
    const result = await runStorageCleanup(store, NOW);
    expect(result.body).toMatchObject({ checked: STORAGE_BATCH + 2, removed: STORAGE_BATCH + 2 });
    expect(calls.filter((c) => c.startsWith("remove:"))).toEqual([`remove:gohan-photos:${STORAGE_BATCH}`, "remove:gohan-photos:1", "remove:child-avatars:1"]);
  });

  it("Storage の削除に失敗したら、予定から外さずに失敗の回数を増やす(ほかのバケットは続ける)", async () => {
    const { store, queue, calls } = fakeStore([entry("q1", "yume-photos", "mom/i/p.jpg"), entry("q2", "tabi-photos", "dad/p/v/x.jpg")]);
    vi.mocked(store.removeObjects).mockImplementation(async (bucket) => {
      calls.push(`remove:${bucket}`);
      if (bucket === "yume-photos") throw new Error("storage down");
    });
    const result = await runStorageCleanup(store, NOW);
    expect(result).toEqual({ status: 200, body: { checked: 2, removed: 1, inUse: 0, failed: 1, unknownBucket: 0 } });
    expect(queue).toEqual([expect.objectContaining({ id: "q1", attempts: 1 })]);
  });

  it("使われているかを確かめられなければ、消さない", async () => {
    const { store, queue } = fakeStore([entry("q1", "evening-photos", "mom/r/p.jpg")], { objects: ["evening-photos/mom/r/p.jpg"] });
    vi.mocked(store.referencedPaths).mockRejectedValue(new Error("db"));
    const result = await runStorageCleanup(store, NOW);
    expect(result.body).toMatchObject({ removed: 0, failed: 1 });
    expect(store.removeObjects).not.toHaveBeenCalled();
    expect(queue[0]?.attempts).toBe(1);
  });

  it("失敗の多いものは後回しにし、上限まで失敗したものは自動では試さない", async () => {
    const { store, calls } = fakeStore([
      entry("q1", "osake-labels", "a.jpg", old(10), 3),
      entry("q2", "osake-labels", "b.jpg", old(0), 0),
      entry("q3", "osake-labels", "c.jpg", old(20), MAX_ATTEMPTS),
    ]);
    const result = await runStorageCleanup(store, NOW);
    expect(result.body).toMatchObject({ checked: 2, removed: 2 });
    expect(vi.mocked(store.referencedPaths).mock.calls[0]?.[2]).toEqual(["b.jpg", "a.jpg"]);
    expect(calls).toContain("remove:osake-labels:2");
  });

  it("知らないバケットは、消さずに失敗として数える", async () => {
    const { store, queue } = fakeStore([entry("q1", "unknown-bucket", "x.jpg")]);
    const result = await runStorageCleanup(store, NOW);
    expect(result.body).toMatchObject({ removed: 0, unknownBucket: 1 });
    expect(store.removeObjects).not.toHaveBeenCalled();
    expect(queue[0]?.attempts).toBe(1);
  });

  it("予定を読めなければ 500 を返し、何も消さない", async () => {
    const { store } = fakeStore([entry("q1", "osake-labels", "a.jpg")]);
    vi.mocked(store.due).mockRejectedValue(new Error("db"));
    await expect(runStorageCleanup(store, NOW)).resolves.toEqual({ status: 500, body: "failed to load storage_cleanup_queue" });
    expect(store.removeObjects).not.toHaveBeenCalled();
  });

  it("ログに、パス(利用者の id を含む)やエラーの本文を出さない", async () => {
    const { store } = fakeStore([entry("q1", "osake-labels", "11111111-aaaa/d1/t1.jpg")]);
    vi.mocked(store.removeObjects).mockRejectedValue(new Error("secret detail 11111111-aaaa"));
    await runStorageCleanup(store, NOW);
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).not.toContain("11111111-aaaa");
    expect(logged).not.toContain("secret");
  });
});

describe("STORAGE_REFERENCES", () => {
  it("どのバケットにも、パスを使う表・列が1つ以上ある", () => {
    for (const [bucket, refs] of Object.entries(STORAGE_REFERENCES)) expect(refs.length, bucket).toBeGreaterThan(0);
  });
});
