"use client";

import { useCallback, useEffect, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useAuth } from "@/lib/auth/AuthProvider";
import { getChildProfiles, type ChildProfile } from "@/lib/db/childProfiles";

/**
 * ログイン中の人が見られるお子さま。未ログイン・読み込み中は null。
 * 読み込みに失敗したときは error に日本語のメッセージを入れる(端末への控えは §13 の 11 で足す)。
 */
export function useChildProfiles() {
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user.id ?? null;
  const [profiles, setProfiles] = useState<ChildProfile[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 読み込みの結果を反映する(setState は Promise の後で行う。読み込みの開始と反映を分けるのは、さくひんノートと同じ)。
  const apply = useCallback((load: Promise<ChildProfile[]>) => {
    return load.then(
      (result) => {
        setProfiles(result);
        setError(null);
      },
      (e: unknown) => {
        console.error(e);
        reportHandledError("list/gohan-child-profiles", e);
        setError(describeErrorForUser(e, "お子さまの読み込みに失敗しました"));
        setProfiles((prev) => prev ?? []);
      },
    );
  }, []);

  const reload = useCallback(() => apply(getChildProfiles()), [apply]);

  useEffect(() => {
    if (authLoading || !userId) return;
    void apply(getChildProfiles());
  }, [authLoading, userId, apply]);

  return { profiles: userId ? profiles : null, error, reload, authLoading, signedIn: !!userId, userId };
}
