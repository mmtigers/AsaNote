"use client";

import { runInStore } from "@/lib/localDb";
import type { MemberSettings } from "@/lib/agePeople";
import type { DreamComment } from "@/lib/db/comments";
import type { ChildProfile } from "@/lib/db/childProfiles";
import type { ExportLink } from "@/lib/db/exportData";
import type { DreamPhoto } from "@/lib/db/media";
import type { Dream } from "@/lib/dreams";
import { resizeToJpeg } from "@/lib/image/resize";

// 通信できないときの閲覧(docs/SPEC.md §9.3・§11 Y56〜Y60)。最後に読めた内容と、写真のサムネイルをこの端末に残し、
// 読み込みに失敗したときに出す。追加・編集・削除は通信が要る(残すのは見るためだけ)。
// 別の人のものを出さないよう、控えはログインしていた人ごとに分け、ログアウト・退会で消す(clearThisDevice)。

export interface CachedDreams {
  dreams: Dream[];
  members: MemberSettings[];
}

/** ゆめに付くもの(リンク・コメント・写真の行)。詳細を通信なしで開くために、ゆめの一覧と一緒に控える。 */
export interface CachedExtras {
  links: ExportLink[];
  comments: DreamComment[];
  photos: DreamPhoto[];
  /** 今の家族の利用者の id(コメントの作者の表示用)。読めなかったときは null。 */
  memberIds: string[] | null;
}

interface CacheShapes {
  dreams: CachedDreams;
  profiles: ChildProfile[];
  extras: CachedExtras;
}
export type CacheKind = keyof CacheShapes;

/** サムネイルの長い辺(px)。 */
export const THUMB_EDGE = 320;
const THUMB_DOWNLOAD_CONCURRENCY = 2;

function key(kind: CacheKind, userId: string): string {
  return `${kind}:${userId}`;
}

export async function saveCached<K extends CacheKind>(kind: K, userId: string, value: CacheShapes[K]): Promise<void> {
  await runInStore("cache", "readwrite", (store) => store.put(value, key(kind, userId)));
}

export async function loadCached<K extends CacheKind>(kind: K, userId: string): Promise<CacheShapes[K] | null> {
  const value = await runInStore<CacheShapes[K] | undefined>("cache", "readonly", (store) => store.get(key(kind, userId)));
  return value ?? null;
}

/**
 * サムネイルを端末に残す。まだ残していないものだけを取ってきて縮め、今の一覧に無いもの(消された写真)は消す。
 * urls は、写真のパス → 表示用の URL(署名付き)。
 */
export async function syncCachedThumbs(urls: Map<string, string>, fetchImpl: typeof fetch = fetch): Promise<void> {
  const keys = (await runInStore<IDBValidKey[]>("thumbs", "readonly", (store) => store.getAllKeys())).map(String);
  for (const stale of keys.filter((k) => !urls.has(k))) await runInStore("thumbs", "readwrite", (store) => store.delete(stale));

  const have = new Set(keys);
  const missing = [...urls.entries()].filter(([path]) => !have.has(path));
  for (let i = 0; i < missing.length; i += THUMB_DOWNLOAD_CONCURRENCY) {
    await Promise.all(
      missing.slice(i, i + THUMB_DOWNLOAD_CONCURRENCY).map(async ([path, url]) => {
        try {
          const response = await fetchImpl(url);
          if (!response.ok) return;
          const thumb = await resizeToJpeg(await response.blob(), THUMB_EDGE);
          await runInStore("thumbs", "readwrite", (store) => store.put(thumb.blob, path));
        } catch (error) {
          // 1枚取れなくても続ける(次に一覧を読んだときに、もう一度取る)。
          console.error(error);
        }
      }),
    );
  }
}

/** 残してあるサムネイルの表示用 URL(blob:)。残していないものは含まない。 */
export async function loadCachedThumbUrls(paths: readonly string[]): Promise<Map<string, string>> {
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
