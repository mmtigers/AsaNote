"use client";

import { runInStore } from "@/lib/localDb";

// 通信できないときの閲覧(docs/SPEC.md §11 D15)。最後に読めたお子さま・作品の一覧と、一覧のサムネイルを
// この端末に残し、読み込みに失敗したときに出す。収蔵・編集・削除は通信が要る(残すのは見るためだけ)。
// 別の人のものを出さないよう、一覧はログインしていた人ごとに分け、ログアウト・退会で消す(clearThisDevice)。

export type CachedListKind = "works" | "profiles";

const THUMB_DOWNLOAD_CONCURRENCY = 4;

function listKey(kind: CachedListKind, userId: string): string {
  return `${kind}:${userId}`;
}

export async function saveCachedList<T>(kind: CachedListKind, userId: string, items: T[]): Promise<void> {
  await runInStore("cache", "readwrite", (store) => store.put(items, listKey(kind, userId)));
}

export async function loadCachedList<T>(kind: CachedListKind, userId: string): Promise<T[] | null> {
  const items = await runInStore<T[] | undefined>("cache", "readonly", (store) => store.get(listKey(kind, userId)));
  return Array.isArray(items) ? items : null;
}

/**
 * サムネイルを端末に残す。まだ残していないものだけを取ってきて、今の一覧に無いもの(削除された作品)は消す。
 * urls は、サムネイルのパス → 表示用の URL(署名付き)。
 */
export async function syncCachedThumbs(urls: Map<string, string>, fetchImpl: typeof fetch = fetch): Promise<void> {
  const keys = (await runInStore<IDBValidKey[]>("thumbs", "readonly", (store) => store.getAllKeys())).map(String);
  const stale = keys.filter((key) => !urls.has(key));
  for (const key of stale) await runInStore("thumbs", "readwrite", (store) => store.delete(key));

  const have = new Set(keys);
  const missing = [...urls.entries()].filter(([path]) => !have.has(path));
  for (let i = 0; i < missing.length; i += THUMB_DOWNLOAD_CONCURRENCY) {
    await Promise.all(
      missing.slice(i, i + THUMB_DOWNLOAD_CONCURRENCY).map(async ([path, url]) => {
        try {
          const response = await fetchImpl(url);
          if (!response.ok) return;
          const blob = await response.blob();
          await runInStore("thumbs", "readwrite", (store) => store.put(blob, path));
        } catch (error) {
          // 1枚取れなくても続ける(次に一覧を読んだときに、もう一度取る)。
          console.error(error);
        }
      }),
    );
  }
}

/** 残してあるサムネイルの表示用 URL(blob:)。残していないものは含まない。 */
export async function loadCachedThumbUrls(paths: string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  for (const path of paths) {
    const blob = await runInStore<Blob | undefined>("thumbs", "readonly", (store) => store.get(path));
    if (blob) urls.set(path, URL.createObjectURL(blob));
  }
  return urls;
}

export async function clearOfflineCache(): Promise<void> {
  await runInStore("cache", "readwrite", (store) => store.clear());
  await runInStore("thumbs", "readwrite", (store) => store.clear());
}

export const OFFLINE_NOTICE = "通信できないため、この端末に残っている前回の内容を表示しています。収蔵・編集は、通信できるときに行ってください。";
