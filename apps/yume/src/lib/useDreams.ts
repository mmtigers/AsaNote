"use client";

import { useCallback, useEffect, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import type { MemberSettings } from "@/lib/agePeople";
import { useAuth } from "@/lib/auth/AuthProvider";
import { listDreams, listMemberSettings } from "@/lib/db/dreams";
import type { Dream } from "@/lib/dreams";
import { loadCached, saveCached } from "@/lib/offlineCache";
import { assertOnline, setOffline } from "@/lib/offlineState";
import { syncOfflineExtras } from "@/lib/syncOfflineExtras";

interface Loaded {
  dreams: Dream[];
  members: MemberSettings[];
}

/**
 * 見られるゆめと、家族のメンバーの設定(呼び名・生まれ年)。未ログイン・読み込み中は dreams が null。
 * 読めたら端末に控え、読み込みに失敗したときは控えを出す(読むだけ。offlineState の印を立てる。SPEC §9.3・Y56〜Y58)。
 * 控えも無いときは error に日本語のメッセージを入れる。
 */
export function useDreams() {
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user.id ?? null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 読み込みの結果を反映する(setState は Promise の後で行う。useChildProfiles と同じ)。
  const apply = useCallback(
    (load: Promise<Loaded>) => {
      return load.then(
        (result) => {
          setLoaded(result);
          setError(null);
          setOffline(false);
          if (userId) {
            void saveCached("dreams", userId, result).catch((e: unknown) => console.error(e));
            void syncOfflineExtras(userId).catch((e: unknown) => console.error(e));
          }
        },
        async (e: unknown) => {
          console.error(e);
          reportHandledError("list/yume-items", e);
          const cached = userId ? await loadCached("dreams", userId).catch(() => null) : null;
          if (cached) {
            setLoaded(cached);
            setError(null);
            setOffline(true);
            return;
          }
          setError(describeErrorForUser(e, "ゆめの読み込みに失敗しました"));
          setLoaded((prev) => prev ?? { dreams: [], members: [] });
        },
      );
    },
    [userId],
  );

  const fetchAll = useCallback(async (): Promise<Loaded> => {
    assertOnline();
    const [dreams, members] = await Promise.all([listDreams(), listMemberSettings()]);
    return { dreams, members };
  }, []);

  const reload = useCallback(() => apply(fetchAll()), [apply, fetchAll]);

  useEffect(() => {
    if (authLoading || !userId) return;
    void apply(fetchAll());
  }, [authLoading, userId, apply, fetchAll]);

  // ログアウトしたら、印を戻す(次にログインした人の画面に残さない)。
  useEffect(() => {
    if (!authLoading && !userId) setOffline(false);
  }, [authLoading, userId]);

  // 通信が戻ったら、自動で読み直す。
  useEffect(() => {
    if (!userId) return;
    const onOnline = () => void reload();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [userId, reload]);

  return {
    dreams: userId ? (loaded?.dreams ?? null) : null,
    members: loaded?.members ?? [],
    error,
    reload,
  };
}
