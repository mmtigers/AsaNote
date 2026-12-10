"use client";

import { useCallback, useMemo, useState } from "react";
import { buildAgePeople, displayNames } from "@/lib/agePeople";
import { useOffline } from "@/lib/offlineState";
import { todayString } from "@/lib/today";
import { useChildProfiles } from "@/lib/useChildProfiles";
import { useDreams } from "@/lib/useDreams";

/**
 * 一覧・詳細・足す画面で使う、ゆめと、年齢の「誰か」に選べる人・呼び名をまとめて読む。
 * 「今年」は、画面を開いたときの端末の日付で決める(日本での利用を前提とする。SPEC §6.1)。
 */
export function useDreamBoard() {
  const { profiles, error: childError, reload: reloadChildren, authLoading, signedIn, userId } = useChildProfiles();
  const { dreams, members, error: dreamError, reload: reloadDreams } = useDreams();
  const [today] = useState(todayString);
  const currentYear = Number(today.slice(0, 4));
  const offline = useOffline();
  const me = userId ?? "";

  const people = useMemo(() => buildAgePeople(profiles ?? [], members, me, today), [profiles, members, me, today]);
  const names = useMemo(() => displayNames(members), [members]);
  const reload = useCallback(() => Promise.all([reloadDreams(), reloadChildren()]).then(() => undefined), [reloadDreams, reloadChildren]);

  return {
    loading: authLoading || (signedIn && (dreams === null || profiles === null)),
    signedIn,
    me,
    dreams: dreams ?? [],
    people,
    names,
    today,
    currentYear,
    /** 通信できず、前に読めた内容(控え)を出している。追加・編集などは使えない(§11 Y56・Y59)。 */
    offline,
    error: dreamError ?? childError,
    reload,
  };
}
