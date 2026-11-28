"use client";

import { useCallback, useEffect, useState } from "react";
import { reportHandledError } from "@note/core/clientErrors";
import { describeErrorForUser } from "@note/core/errors";
import { useAuth } from "@/lib/auth/AuthProvider";
import { getPhotoUrls, listWorks, type Work } from "@/lib/db/works";

/**
 * 見られる作品と、一覧用のサムネイルの URL。未ログイン・読み込み中は works が null。
 * 写真の URL を取れなくても、作品の一覧は出す(写真の枠だけ出る)。
 */
export function useWorks() {
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user.id ?? null;
  const [works, setWorks] = useState<Work[] | null>(null);
  const [thumbUrls, setThumbUrls] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      listWorks().then(
        async (list) => {
          setWorks(list);
          setError(null);
          try {
            setThumbUrls(await getPhotoUrls(list.map((w) => w.thumbPath)));
          } catch (e) {
            console.error(e);
            reportHandledError("sakuhin/thumb-urls", e);
          }
        },
        (e: unknown) => {
          console.error(e);
          reportHandledError("list/sakuhin-works", e);
          setError(describeErrorForUser(e, "作品の読み込みに失敗しました"));
          setWorks((prev) => prev ?? []);
        },
      ),
    [],
  );

  useEffect(() => {
    if (authLoading || !userId) return;
    void load();
  }, [authLoading, userId, load]);

  return { works: userId ? works : null, thumbUrls, error, reload: load };
}
