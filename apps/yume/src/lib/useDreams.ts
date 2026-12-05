"use client";

import { useCallback, useEffect, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import type { MemberSettings } from "@/lib/agePeople";
import { useAuth } from "@/lib/auth/AuthProvider";
import { listDreams, listMemberSettings } from "@/lib/db/dreams";
import type { Dream } from "@/lib/dreams";

interface Loaded {
  dreams: Dream[];
  members: MemberSettings[];
}

/**
 * 見られるゆめと、家族のメンバーの設定(呼び名・生まれ年)。未ログイン・読み込み中は dreams が null。
 * 読み込みに失敗したときは error に日本語のメッセージを入れる(端末への控えは §13 の 11 で足す)。
 */
export function useDreams() {
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user.id ?? null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 読み込みの結果を反映する(setState は Promise の後で行う。useChildProfiles と同じ)。
  const apply = useCallback((load: Promise<Loaded>) => {
    return load.then(
      (result) => {
        setLoaded(result);
        setError(null);
      },
      (e: unknown) => {
        console.error(e);
        reportHandledError("list/yume-items", e);
        setError(describeErrorForUser(e, "ゆめの読み込みに失敗しました"));
        setLoaded((prev) => prev ?? { dreams: [], members: [] });
      },
    );
  }, []);

  const fetchAll = useCallback(async (): Promise<Loaded> => {
    const [dreams, members] = await Promise.all([listDreams(), listMemberSettings()]);
    return { dreams, members };
  }, []);

  const reload = useCallback(() => apply(fetchAll()), [apply, fetchAll]);

  useEffect(() => {
    if (authLoading || !userId) return;
    void apply(fetchAll());
  }, [authLoading, userId, apply, fetchAll]);

  return {
    dreams: userId ? (loaded?.dreams ?? null) : null,
    members: loaded?.members ?? [],
    error,
    reload,
  };
}
