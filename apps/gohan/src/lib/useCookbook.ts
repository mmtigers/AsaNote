"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getGroupMembers } from "@note/core/family/db/groups";
import type { GroupMemberProfile } from "@note/core/family/types/group";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useAuth } from "@/lib/auth/AuthProvider";
import { withBuiltins } from "@/lib/builtins";
import { displayNameOf, getChildProfiles, type ChildProfile } from "@/lib/db/childProfiles";
import { listDisplayNames, listLogs, listRecipes } from "@/lib/db/recipes";
import type { Log, Recipe } from "@/lib/recipes";

interface Loaded {
  rows: Recipe[];
  logs: Log[];
  names: Map<string, string>;
  members: GroupMemberProfile[];
  children: ChildProfile[];
}

export interface Person {
  id: string;
  name: string;
}

/**
 * 図鑑・レシピ・記録の画面で使う、レシピ(はじめの20品を含む)・記録・家族の大人と子ども(docs/SPEC.md §2)。
 * 大人は家族のグループのメンバー(グループに入っていなければ自分だけ)。呼び名は各自の「自分の情報」。
 */
export function useCookbook() {
  const { session, loading: authLoading } = useAuth();
  const me = session?.user.id ?? null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  // まだ一度も読めずに失敗したか。空のデータで「まだ記録なし」を並べず、読み直しを出す(#529)。
  const [loadFailed, setLoadFailed] = useState(false);
  const loadedOnce = useRef(false);

  const apply = useCallback((load: Promise<Loaded>) => {
    return load.then(
      (result) => {
        setLoaded(result);
        loadedOnce.current = true;
        setLoadFailed(false);
        setError(null);
      },
      (e: unknown) => {
        console.error(e);
        reportHandledError("list/gohan-recipes", e);
        setError(describeErrorForUser(e, "レシピの読み込みに失敗しました"));
        if (!loadedOnce.current) setLoadFailed(true);
        setLoaded((prev) => prev ?? { rows: [], logs: [], names: new Map(), members: [], children: [] });
      },
    );
  }, []);

  const fetchAll = useCallback(async (): Promise<Loaded> => {
    const [rows, logs, names, members, children] = await Promise.all([listRecipes(), listLogs(), listDisplayNames(), getGroupMembers(), getChildProfiles()]);
    return { rows, logs, names, members, children };
  }, []);

  const reload = useCallback(() => apply(fetchAll()), [apply, fetchAll]);

  useEffect(() => {
    if (authLoading || !me) return;
    void apply(fetchAll());
  }, [authLoading, me, apply, fetchAll]);

  const recipes = useMemo(() => withBuiltins(loaded?.rows ?? []), [loaded]);

  const adults: Person[] = useMemo(() => {
    if (!me) return [];
    const names = loaded?.names ?? new Map<string, string>();
    const members = [...(loaded?.members ?? [])].sort((a, b) => a.joined_at.localeCompare(b.joined_at));
    const ids = members.length > 0 ? members.map((m) => m.user_id) : [me];
    if (!ids.includes(me)) ids.unshift(me);
    return ids.map((id) => ({ id, name: names.get(id) ?? (id === me ? "あなた" : "家族") }));
  }, [loaded, me]);

  const kids: Person[] = useMemo(() => (loaded?.children ?? []).map((c) => ({ id: c.id, name: displayNameOf(c) })), [loaded]);

  const nameOfAdult = useCallback((id: string) => adults.find((a) => a.id === id)?.name ?? "元メンバー", [adults]);
  const nameOfKid = useCallback((id: string) => kids.find((k) => k.id === id)?.name ?? "お子さま", [kids]);

  return {
    loading: authLoading || (!!me && loaded === null),
    signedIn: !!me,
    /** まだ一度も読めずに、読み込みに失敗した(はじめの料理を「まだ記録なし」で並べない。#529)。 */
    loadFailed: !!me && loadFailed,
    me,
    recipes,
    logs: loaded?.logs ?? [],
    adults,
    kids,
    nameOfAdult,
    nameOfKid,
    error,
    reload,
  };
}

export type Cookbook = ReturnType<typeof useCookbook>;
