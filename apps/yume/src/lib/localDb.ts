"use client";

// この端末の保存領域(IndexedDB)。ゆめノートで使う箱をここで決める(版を上げるときは、ここだけ直す)。
//   cache:  最後に読めた内容(ゆめ・お子さま・リンク・コメント・写真の行)。通信できないときに出す(offlineCache.ts。SPEC §9.3)
//   thumbs: 写真のサムネイルの画像(同上)
// 入力途中の下書きは、ここではなく localStorage に置く(dreamDraft.ts)。

export const DB_NAME = "yume-note";
export const DB_VERSION = 1;
export type StoreName = "cache" | "thumbs";
const STORES: StoreName[] = ["cache", "thumbs"];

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
