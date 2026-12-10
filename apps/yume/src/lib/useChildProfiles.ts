"use client";

import { useCallback, useEffect, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useAuth } from "@/lib/auth/AuthProvider";
import { getChildProfiles, type ChildProfile } from "@/lib/db/childProfiles";
import { loadCached, saveCached } from "@/lib/offlineCache";
import { assertOnline } from "@/lib/offlineState";

/**
 * ログイン中の人が見られるお子さま。未ログイン・読み込み中は null。
 * 読めたら端末に控え、読み込みに失敗したときは控えを出す(SPEC §9.3)。控えも無いときは error に日本語のメッセージを入れる。
 */
export function useChildProfiles() {
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user.id ?? null;
  const [profiles, setProfiles] = useState<ChildProfile[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 読み込みの結果を反映する(setState は Promise の後で行う。読み込みの開始と反映を分けるのは、かざるノートと同じ)。
  const apply = useCallback(
    (load: Promise<ChildProfile[]>) => {
      return load.then(
        (result) => {
          setProfiles(result);
          setError(null);
          if (userId) void saveCached("profiles", userId, result).catch((e: unknown) => console.error(e));
        },
        async (e: unknown) => {
          console.error(e);
          reportHandledError("list/yume-child-profiles", e);
          const cached = userId ? await loadCached("profiles", userId).catch(() => null) : null;
          if (cached) {
            setProfiles(cached);
            setError(null);
            return;
          }
          setError(describeErrorForUser(e, "お子さまの読み込みに失敗しました"));
          setProfiles((prev) => prev ?? []);
        },
      );
    },
    [userId],
  );

  const fetchProfiles = useCallback(async () => {
    assertOnline();
    return getChildProfiles();
  }, []);
  const reload = useCallback(() => apply(fetchProfiles()), [apply, fetchProfiles]);

  useEffect(() => {
    if (authLoading || !userId) return;
    void apply(fetchProfiles());
  }, [authLoading, userId, apply, fetchProfiles]);

  return { profiles: userId ? profiles : null, error, reload, authLoading, signedIn: !!userId, userId };
}
