"use client";

import { getGroupMembers } from "@note/core/family/db/groups";
import { listAllLinks, listAllComments } from "@/lib/db/exportData";
import { getPhotoUrls, listAllPhotos } from "@/lib/db/media";
import { saveCached, syncCachedThumbs } from "@/lib/offlineCache";

/**
 * ゆめに付くもの(リンク・コメント・写真の行)と写真のサムネイルを、端末の控えに残す(SPEC §9.3・Y58)。
 * ゆめの一覧を読めたあとに、画面を待たせず裏で行う。どれかが読めなければ、控えは前のままにする。
 */
export async function syncOfflineExtras(userId: string): Promise<void> {
  const [links, comments, photos, memberIds] = await Promise.all([
    listAllLinks(),
    listAllComments(),
    listAllPhotos(),
    getGroupMembers().then(
      (members) => members.map((m) => m.user_id),
      () => null,
    ),
  ]);
  await saveCached("extras", userId, { links, comments, photos, memberIds });
  await syncCachedThumbs(await getPhotoUrls(photos.map((p) => p.path)));
}
