"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useAuth } from "@/lib/auth/AuthProvider";
import { getPhotoUrls, listWorks, type Work } from "@/lib/db/works";
import { normalizeFrame } from "@/constants/works";
import { OFFLINE_NOTICE, loadCachedList, loadCachedThumbUrls, saveCachedList, syncCachedThumbs } from "@/lib/offlineCache";

/**
 * 見られる作品と、一覧用のサムネイルの URL。未ログイン・読み込み中は works が null。
 * 写真の URL を取れなくても、作品の一覧は出す(写真の枠だけ出る)。
 * 読めたら一覧とサムネイルを端末に残し、通信できないときは残してある内容を出す(SPEC §11 D15)。
 */
export function useWorks() {
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user.id ?? null;
  const [works, setWorks] = useState<Work[] | null>(null);
  const [thumbUrls, setThumbUrls] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);

  const [offline, setOffline] = useState(false);
  // まだ一度も読めず、端末の控えも無く失敗したか。「まだ作品がありません」を出さない(#642)。
  const [loadFailed, setLoadFailed] = useState(false);
  const loadedOnce = useRef(false);

  const load = useCallback(
    () =>
      listWorks().then(
        async (list) => {
          setWorks(list);
          loadedOnce.current = true;
          setLoadFailed(false);
          setError(null);
          setOffline(false);
          if (userId) void saveCachedList("works", userId, list).catch((e: unknown) => console.error(e));
          try {
            const urls = await getPhotoUrls(list.map((w) => w.thumbPath));
            setThumbUrls(urls);
            void syncCachedThumbs(urls).catch((e: unknown) => console.error(e));
          } catch (e) {
            console.error(e);
            reportHandledError("sakuhin/thumb-urls", e);
          }
        },
        async (e: unknown) => {
          console.error(e);
          reportHandledError("list/sakuhin-works", e);
          const cached = userId ? await loadCachedList<Work>("works", userId).catch(() => null) : null;
          if (cached) {
            // 更新前に控えた作品には、昔の額縁の値(木・自動など)が残っていることがある。
            loadedOnce.current = true;
            setLoadFailed(false);
            setWorks(cached.map((w) => ({ ...w, frame: normalizeFrame(w.frame) })));
            setOffline(true);
            setError(OFFLINE_NOTICE);
            setThumbUrls(await loadCachedThumbUrls(cached.map((w) => w.thumbPath)).catch(() => new Map<string, string>()));
            return;
          }
          setError(describeErrorForUser(e, "作品の読み込みに失敗しました"));
          if (!loadedOnce.current) setLoadFailed(true);
          setWorks((prev) => prev ?? []);
        },
      ),
    [userId],
  );

  useEffect(() => {
    if (authLoading || !userId) return;
    void load();
  }, [authLoading, userId, load]);

  return { works: userId ? works : null, thumbUrls, error, offline, loadFailed: !!userId && loadFailed, reload: load };
}
