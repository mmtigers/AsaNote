"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { toDateInputValue } from "@note/core/platform/date";
import { describeErrorForUser } from "@note/core/platform/errors";
import { getGroupMembers, getMyGroup } from "@note/core/family/db/groups";
import type { GroupMemberProfile } from "@note/core/family/types/group";
import { useAuth } from "@/lib/auth/AuthProvider";
import { createDrink, createTasting, deleteDrink, deleteTasting, listDisplayNames, listDrinks, listTastings, setDrinkShared } from "@/lib/db/drinks";
import type { Kind } from "@/lib/kinds";
import { findSameDrink, validateDraft, type RecordDraft } from "@/lib/record";
import type { Drink, Tasting } from "@/lib/types";

export interface Person {
  id: string;
  name: string;
}

interface Loaded {
  drinks: Drink[];
  tastings: Tasting[];
  names: Map<string, string>;
  members: GroupMemberProfile[];
  inGroup: boolean;
}

/** ログイン中の人に見えるお酒と記録、家族の呼び名。読み込み・エラー・記録の保存を持つ。 */
export function useOsake() {
  const { session, loading: authLoading } = useAuth();
  const me = session?.user.id ?? null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => toDateInputValue(new Date()));

  const fetchAll = useCallback(async (): Promise<Loaded> => {
    const [drinks, tastings, names, group, members] = await Promise.all([
      listDrinks(),
      listTastings(),
      listDisplayNames(),
      getMyGroup(),
      getGroupMembers(),
    ]);
    return { drinks, tastings, names, members, inGroup: group !== null };
  }, []);

  const reload = useCallback(async () => {
    if (!me) return;
    try {
      setLoaded(await fetchAll());
      setError(null);
    } catch (e) {
      console.error(e);
      reportHandledError("osake/load", e);
      setError(describeErrorForUser(e, "読み込みに失敗しました"));
      setLoaded((prev) => prev ?? { drinks: [], tastings: [], names: new Map(), members: [], inGroup: false });
    }
  }, [me, fetchAll]);

  useEffect(() => {
    if (authLoading || !me) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ログイン確定後に一度だけ読み込む(setState は非同期の後)
    void reload();
  }, [authLoading, me, reload]);

  /** 自分と家族(参加した順)。家族グループに入っていなければ自分だけ。 */
  const people: Person[] = useMemo(() => {
    if (!me) return [];
    const names = loaded?.names ?? new Map<string, string>();
    const ids = [...(loaded?.members ?? [])].sort((a, b) => a.joined_at.localeCompare(b.joined_at)).map((m) => m.user_id);
    const rest = ids.filter((id) => id !== me);
    return [me, ...rest].map((id) => ({ id, name: id === me ? (names.get(id) ?? "自分") : (names.get(id) ?? "家族") }));
  }, [loaded, me]);

  /**
   * 記録を保存する。登録済みのお酒(または同じ種類・同じ名前のお酒)があればそこへ足し、なければお酒を新しく登録する。
   * 成功したら、記録したお酒を返す。失敗したら null(エラーは error に入る)。
   */
  const record = useCallback(
    async (draft: RecordDraft): Promise<Drink | null> => {
      const problem = validateDraft(draft, today);
      if (problem) {
        setError(problem);
        return null;
      }
      try {
        const drinks = loaded?.drinks ?? [];
        let drink =
          (draft.drinkId ? drinks.find((d) => d.id === draft.drinkId) : null) ?? findSameDrink(drinks, draft.kind, draft.name);
        if (!drink) {
          drink = await createDrink({
            kind: draft.kind,
            name: draft.name,
            wineColor: draft.wineColor,
            origin: draft.origin,
            shared: draft.shared,
          });
        }
        const tasting = await createTasting({
          drinkId: drink.id,
          tastedOn: draft.tastedOn,
          rating: draft.rating!,
          body: draft.body!,
          axis: draft.axis!,
          cups: draft.cups,
          scene: draft.scene,
          memo: draft.memo,
        });
        const saved = drink;
        setLoaded((prev) =>
          prev
            ? {
                ...prev,
                drinks: prev.drinks.some((d) => d.id === saved.id) ? prev.drinks : [saved, ...prev.drinks],
                tastings: [tasting, ...prev.tastings],
              }
            : prev,
        );
        setError(null);
        return saved;
      } catch (e) {
        console.error(e);
        reportHandledError("osake/record", e);
        setError(describeErrorForUser(e, "保存に失敗しました"));
        await reload();
        return null;
      }
    },
    [loaded, today, reload],
  );

  /** 家族への共有を切り替える。 */
  const toggleShared = useCallback(
    async (drinkId: string, shared: boolean): Promise<boolean> => {
      try {
        await setDrinkShared(drinkId, shared);
        setLoaded((prev) => (prev ? { ...prev, drinks: prev.drinks.map((d) => (d.id === drinkId ? { ...d, shared } : d)) } : prev));
        setError(null);
        return true;
      } catch (e) {
        console.error(e);
        reportHandledError("osake/share", e);
        setError(describeErrorForUser(e, "共有の切り替えに失敗しました"));
        return false;
      }
    },
    [],
  );

  /** お酒を消す(記録も消える)。 */
  const removeDrink = useCallback(async (drinkId: string): Promise<boolean> => {
    try {
      await deleteDrink(drinkId);
      setLoaded((prev) =>
        prev ? { ...prev, drinks: prev.drinks.filter((d) => d.id !== drinkId), tastings: prev.tastings.filter((t) => t.drinkId !== drinkId) } : prev,
      );
      setError(null);
      return true;
    } catch (e) {
      console.error(e);
      reportHandledError("osake/delete-drink", e);
      setError(describeErrorForUser(e, "消すのに失敗しました"));
      return false;
    }
  }, []);

  /** 記録を1件消す。 */
  const removeTasting = useCallback(async (tastingId: string): Promise<boolean> => {
    try {
      await deleteTasting(tastingId);
      setLoaded((prev) => (prev ? { ...prev, tastings: prev.tastings.filter((t) => t.id !== tastingId) } : prev));
      setError(null);
      return true;
    } catch (e) {
      console.error(e);
      reportHandledError("osake/delete-tasting", e);
      setError(describeErrorForUser(e, "消すのに失敗しました"));
      return false;
    }
  }, []);

  return {
    me,
    today,
    loading: authLoading || (!!me && loaded === null),
    signedIn: !!me,
    drinks: loaded?.drinks ?? [],
    tastings: loaded?.tastings ?? [],
    people,
    inGroup: loaded?.inGroup ?? false,
    error,
    setError,
    reload,
    record,
    toggleShared,
    removeDrink,
    removeTasting,
  };
}

export type { Kind };
