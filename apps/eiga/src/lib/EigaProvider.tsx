"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useAuth } from "@/lib/auth/AuthProvider";
import { getChildProfiles } from "@/lib/db/childProfiles";
import { isInGroup, loadAll, type EigaData } from "@/lib/db/store";
import type { Child } from "@/lib/types";
import { todayString } from "@/lib/today";

// ログイン中の人に見える映画・自分の観た記録・自分のランキング・お子さまをまとめて持つ(件数は多くないので、まとめて読む)。
// 書き込みのあとは reload() で読み直す(サーバーの状態が正)。

interface EigaState {
  ready: boolean;
  /** まだ一度も読めずに、読み込みに失敗した(空の一覧を出さない。#529)。 */
  loadFailed: boolean;
  /** 直近の読み込みが失敗した(このときだけ「もう一度読み込む」を出す)。 */
  reloadNeeded: boolean;
  error: string | null;
  userId: string | null;
  today: string;
  data: EigaData;
  children: Child[];
  inGroup: boolean;
  reload: () => Promise<void>;
  /** 画面で受け止めたエラーを出す(null で消す)。 */
  setError: (message: string | null) => void;
}

const EMPTY: EigaData = { movies: [], watches: [], rank: [] };
const Ctx = createContext<EigaState | null>(null);

export function EigaProvider({ children: node }: { children: ReactNode }) {
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user.id ?? null;
  const [data, setData] = useState<EigaData>(EMPTY);
  const [kids, setKids] = useState<Child[]>([]);
  const [inGroup, setInGroup] = useState(false);
  const [ready, setReady] = useState(false);
  // 一度でも読めたか。まだ読めずに失敗したら、空のデータで「まだありません」を出さず、読み直しを出す(#529)。
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [lastLoadFailed, setLastLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const today = todayString();

  const reload = useCallback(async () => {
    if (!userId) return;
    try {
      const [d, profiles, grouped] = await Promise.all([loadAll(userId), getChildProfiles(), isInGroup(userId)]);
      setInGroup(grouped);
      setData(d);
      setKids(profiles.map((p) => ({ id: p.id, name: p.nickname?.trim() || p.name, birthDate: p.birth_date ?? null })));
      setLoadedOnce(true);
      setLastLoadFailed(false);
      setError(null);
    } catch (e) {
      console.error(e);
      reportHandledError("load/eiga-all", e);
      setLastLoadFailed(true);
      setError(describeErrorForUser(e, "読み込みに失敗しました"));
    } finally {
      setReady(true);
    }
  }, [userId]);

  useEffect(() => {
    if (authLoading || !userId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ログイン確定後の初回の読み込み(setState は Promise の後)
    void reload();
  }, [authLoading, userId, reload]);

  const value = useMemo<EigaState>(
    () => ({
      ready: authLoading ? false : !userId || ready,
      loadFailed: !!userId && ready && !loadedOnce && lastLoadFailed,
      error,
      reloadNeeded: lastLoadFailed,
      userId,
      today,
      data: userId ? data : EMPTY,
      children: userId ? kids : [],
      inGroup,
      reload,
      setError,
    }),
    [authLoading, userId, ready, loadedOnce, lastLoadFailed, error, today, data, kids, inGroup, reload],
  );
  return <Ctx.Provider value={value}>{node}</Ctx.Provider>;
}

export function useEiga(): EigaState {
  const v = useContext(Ctx);
  if (!v) throw new Error("EigaProvider の外では使えません");
  return v;
}
