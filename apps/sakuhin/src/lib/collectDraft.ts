"use client";

import type { WorkInput } from "@/lib/db/works";

// 収蔵の入力途中の内容を、この端末に残す(docs/SPEC.md §7)。画面を閉じても、通信できずに保存に失敗しても、
// 次に「収蔵する」を開いたときに続きから収蔵できるようにする。残すのは1件だけ(作品の情報の画面まで進んだもの)。
// 補正した写真(JPEG)を含むので、localStorage ではなく IndexedDB に置く。
// 別の人がログインした端末で出さないよう、ログインしていた人の id も残し、ログアウト・退会で消す。

const DB_NAME = "sakuhin-note";
const STORE = "drafts";
const KEY = "collect";

export interface CollectDraft {
  userId: string;
  form: WorkInput;
  /** 補正した写真(JPEG)。 */
  image: Blob;
  wasCorrected: boolean;
  savedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("indexedDB is not available"));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function saveCollectDraft(draft: CollectDraft): Promise<void> {
  await run("readwrite", (store) => store.put(draft, KEY));
}

/** その人の下書き。無い・別の人のものなら null。 */
export async function loadCollectDraft(userId: string): Promise<CollectDraft | null> {
  const draft = (await run<CollectDraft | undefined>("readonly", (store) => store.get(KEY))) ?? null;
  return draft && draft.userId === userId ? draft : null;
}

export async function clearCollectDraft(): Promise<void> {
  await run("readwrite", (store) => store.delete(KEY));
}
