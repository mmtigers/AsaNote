"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useAuth } from "@/lib/auth/AuthProvider";
import { getChildProfiles, type ChildProfile } from "@/lib/db/childProfiles";
import { OFFLINE_NOTICE, loadCachedList, saveCachedList } from "@/lib/offlineCache";

/**
 * ログイン中の人が見られるお子さま(と館の名前)。未ログイン・読み込み中は null。
 * 読み込みに失敗したときは error に日本語のメッセージを入れる。通信できないときは、端末に残してある前回の一覧を出す。
 */
export function useChildProfiles() {
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user.id ?? null;
  const [profiles, setProfiles] = useState<ChildProfile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // まだ一度も読めず、端末の控えも無く失敗したか。「まだ登録されていません」を出さない(#642)。
  const [loadFailed, setLoadFailed] = useState(false);
  const loadedOnce = useRef(false);

  const apply = useCallback(
    (load: Promise<ChildProfile[]>) => {
      return load.then(
        (result) => {
          setProfiles(result);
          loadedOnce.current = true;
          setLoadFailed(false);
          setError(null);
          if (userId) void saveCachedList("profiles", userId, result).catch((e: unknown) => console.error(e));
        },
        async (e: unknown) => {
          console.error(e);
          reportHandledError("list/sakuhin-child-profiles", e);
          const cached = userId ? await loadCachedList<ChildProfile>("profiles", userId).catch(() => null) : null;
          if (cached) {
            loadedOnce.current = true;
            setLoadFailed(false);
            setProfiles(cached);
            setError(OFFLINE_NOTICE);
            return;
          }
          setError(describeErrorForUser(e, "お子さまの読み込みに失敗しました"));
          if (!loadedOnce.current) setLoadFailed(true);
          setProfiles((prev) => prev ?? []);
        },
      );
    },
    [userId],
  );

  const reload = useCallback(() => apply(getChildProfiles()), [apply]);

  useEffect(() => {
    if (authLoading || !userId) return;
    void apply(getChildProfiles());
  }, [authLoading, userId, apply]);

  return { profiles: userId ? profiles : null, error, loadFailed: !!userId && loadFailed, reload, authLoading, signedIn: !!userId, userId };
}
