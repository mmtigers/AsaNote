"use client";

// この端末の保存領域(IndexedDB)。さくひんノートで使う箱をここで決める(版を上げるときは、ここだけ直す)。
//   drafts: 収蔵の入力途中の作品(collectDraft.ts)
//   cache:  最後に読めた一覧(お子さま・作品)。通信できないときに出す(offlineCache.ts。SPEC §11 D15)
//   thumbs: 一覧のサムネイルの画像(同上)
// 版1は drafts だけだった。版2で cache と thumbs を足す(既存の drafts はそのまま残る)。

export const DB_NAME = "sakuhin-note";
export const DB_VERSION = 2;
export type StoreName = "drafts" | "cache" | "thumbs";
const STORES: StoreName[] = ["drafts", "cache", "thumbs"];

export function openLocalDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("indexedDB is not available"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      for (const name of STORES) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** 1つの箱に対して、1つの要求を行う。 */
export async function runInStore<T>(store: StoreName, mode: IDBTransactionMode, action: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openLocalDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(db.transaction(store, mode).objectStore(store));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}
