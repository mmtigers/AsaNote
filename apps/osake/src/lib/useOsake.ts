"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useToday } from "@note/core/platform/useToday";
import { getGroupMembers, getMyGroup } from "@note/core/family/db/groups";
import type { GroupMemberProfile } from "@note/core/family/types/group";
import { useAuth } from "@/lib/auth/AuthProvider";
import {
  createDrink,
  createTasting,
  deleteDrink,
  deleteTasting,
  listDisplayNames,
  listDrinks,
  listTastings,
  removePhotos,
  setDrinkShared,
  setTastingPhoto,
  tastingExists,
  updateDrink as updateDrinkRow,
  updateTasting as updateTastingRow,
  uploadPhoto,
  type DrinkChanges,
} from "@/lib/db/drinks";
import { ImageResizeError, resizeToJpeg } from "@/lib/imageResize";
import type { Kind } from "@/lib/kinds";
import { tastingPhotoPath } from "@/lib/photoPath";
import { drinkFieldsChanged, findSameDrink, validateDraft, validateEditDraftField, type RecordDraft } from "@/lib/record";
import type { Drink, Tasting } from "@/lib/types";

/** 直すときの写真の扱い(#599)。keep: そのまま / remove: 外す / replace: とりかえる。 */
export type PhotoChange = { type: "keep" } | { type: "remove" } | { type: "replace"; file: Blob };

/** 新しく作るお酒・記録の id。入力の画面を開いたときに決める(やり直しても同じ行になり、二重にならない。#733)。 */
export interface RecordIds {
  drinkId: string;
  tastingId: string;
}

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
  const loadedRef = useRef<Loaded | null>(null);
  useEffect(() => {
    loadedRef.current = loaded;
  }, [loaded]);
  // 開いたまま日付が変わっても、今日を選べるように更新する(#488)
  const today = useToday();
  const [loadFailed, setLoadFailed] = useState(false);
  // 直近の読み込みが失敗したか。帯の「もう一度読み込む」は、このときだけ出す(書き込みの失敗には出さない。#645)。
  const [reloadNeeded, setReloadNeeded] = useState(false);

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
      setLoadFailed(false);
      setReloadNeeded(false);
      setError(null);
    } catch (e) {
      console.error(e);
      reportHandledError("osake/load", e);
      setError(describeErrorForUser(e, "読み込みに失敗しました"));
      setReloadNeeded(true);
      // まだ一度も読めていなければ、空のデータで「まだありません」を出さず、読み直しを出す(#529)。
      setLoadFailed((prev) => prev || loadedRef.current === null);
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
    async (draft: RecordDraft, photo: Blob | null, ids: RecordIds): Promise<Drink | null> => {
      const problem = validateDraft(draft, today);
      if (problem) {
        setError(problem);
        return null;
      }
      // 写真は、何かを書き込む前に端末で縮小しておく(読めない写真で、お酒だけが登録されて残らないように。#706)。
      let jpeg: Blob | null = null;
      if (photo && me) {
        try {
          jpeg = await resizeToJpeg(photo);
        } catch (e) {
          setError(e instanceof ImageResizeError && e.reason === "too-large" ? "写真が大きすぎます" : "写真を読み込めませんでした");
          return null;
        }
      }
      try {
        const drinks = loaded?.drinks ?? [];
        let drink =
          (draft.drinkId ? drinks.find((d) => d.id === draft.drinkId) : null) ?? findSameDrink(drinks, draft.kind, draft.name);
        if (!drink) {
          drink = await createDrink(ids.drinkId, {
            kind: draft.kind,
            name: draft.name,
            wineColor: draft.wineColor,
            origin: draft.origin,
            shared: draft.shared,
          });
        }
        // 写真を置いてから、記録の行を作る。
        const tastingId = ids.tastingId;
        let photoPath: string | null = null;
        if (jpeg && me) {
          photoPath = tastingPhotoPath(me, drink.id, tastingId);
          await uploadPhoto(photoPath, jpeg, { replace: true });
        }
        let tasting: Tasting;
        try {
          tasting = await createTasting({
            id: tastingId,
            photoPath,
            drinkId: drink.id,
            tastedOn: draft.tastedOn,
            rating: draft.rating!,
            body: draft.body!,
            axis: draft.axis!,
            cups: draft.cups,
            scene: draft.scene,
            memo: draft.memo,
          });
        } catch (e) {
          // 行が無いと確かめられたときだけ、置いた写真を消す(応答だけが失われて、行は入っていることがある。#733)。
          if (photoPath && !(await tastingExists(tastingId).catch(() => true))) await removePhotos([photoPath]);
          throw e;
        }
        const saved = drink;
        setLoaded((prev) =>
          prev
            ? {
                ...prev,
                drinks: prev.drinks.some((d) => d.id === saved.id) ? prev.drinks.map((d) => (d.id === saved.id ? saved : d)) : [saved, ...prev.drinks],
                // やり直しでは、前の試行の記録を読み直して持っていることがある。
                tastings: [tasting, ...prev.tastings.filter((t) => t.id !== tasting.id)],
              }
            : prev,
        );
        setError(null);
        return saved;
      } catch (e) {
        console.error(e);
        reportHandledError("osake/record", e);
        // reload は成功するとエラーを消すので、失敗はそのあとに出す。
        await reload();
        setError(describeErrorForUser(e, "保存に失敗しました"));
        return null;
      }
    },
    [loaded, today, reload, me],
  );

  /** お酒の名前・種類・ワインの色・産地を直す(登録した本人だけ。#599)。成功したら直したお酒、失敗したら null。 */
  const updateDrink = useCallback(async (drinkId: string, changes: DrinkChanges): Promise<Drink | null> => {
    try {
      const saved = await updateDrinkRow(drinkId, changes);
      setLoaded((prev) => (prev ? { ...prev, drinks: prev.drinks.map((d) => (d.id === saved.id ? saved : d)) } : prev));
      setError(null);
      return saved;
    } catch (e) {
      console.error(e);
      reportHandledError("osake/update-drink", e);
      setError(describeErrorForUser(e, "保存に失敗しました"));
      return null;
    }
  }, []);

  /**
   * 自分の記録を直す(#599)。お酒を登録した本人なら、お酒の名前・種類・ワインの色・産地も一緒に直す。
   * 写真をとりかえる・外すときは、先に記録の行から写真を外してから古い写真を消す(行が無い写真を指さない。#492)。
   * 写真の置き場所は記録ごとに1つに決まっている(DB の制約)ので、とりかえるときは古い写真を消してから新しい写真を置く。
   * 成功したら true。失敗したら false(エラーは error に入る)。
   */
  const updateTasting = useCallback(
    async (tastingId: string, draft: RecordDraft, photo: PhotoChange = { type: "keep" }): Promise<boolean> => {
      const tasting = loadedRef.current?.tastings.find((t) => t.id === tastingId) ?? null;
      const drink = tasting ? (loadedRef.current?.drinks.find((d) => d.id === tasting.drinkId) ?? null) : null;
      if (!tasting || !drink || !me || tasting.createdBy !== me) {
        setError("この記録は直せません");
        return false;
      }
      const canEditDrink = drink.createdBy === me;
      const problem = validateEditDraftField(draft, today, canEditDrink);
      if (problem) {
        setError(problem.message);
        return false;
      }
      // 写真は、何かを書き換える前に端末で縮小しておく(読めない写真なら、何も変えずにやめる)。
      let jpeg: Blob | null = null;
      if (photo.type === "replace") {
        try {
          jpeg = await resizeToJpeg(photo.file);
        } catch (e) {
          setError(e instanceof ImageResizeError && e.reason === "too-large" ? "写真が大きすぎます" : "写真を読み込めませんでした");
          return false;
        }
      }
      try {
        let savedDrink = drink;
        if (canEditDrink && drinkFieldsChanged(drink, draft)) {
          savedDrink = await updateDrinkRow(drink.id, { kind: draft.kind, name: draft.name, wineColor: draft.wineColor, origin: draft.origin });
        }
        const changesPhoto = photo.type !== "keep";
        let saved = await updateTastingRow(
          tastingId,
          { tastedOn: draft.tastedOn, rating: draft.rating!, body: draft.body!, axis: draft.axis!, cups: draft.cups, scene: draft.scene, memo: draft.memo },
          changesPhoto ? null : undefined,
        );
        let photoFailed = false;
        if (changesPhoto) {
          // 行から外したので、古い写真(と、とりかえるときは新しい写真の置き場所)を消す。
          const path = tastingPhotoPath(me, tasting.drinkId, tasting.id);
          const stale = [...new Set([...(tasting.photoPath ? [tasting.photoPath] : []), ...(jpeg ? [path] : [])])];
          await removePhotos(stale);
          if (jpeg) {
            try {
              await uploadPhoto(path, jpeg);
              try {
                saved = await setTastingPhoto(tasting.id, path);
              } catch (e) {
                await removePhotos([path]);
                throw e;
              }
            } catch (e) {
              console.error(e);
              reportHandledError("osake/update-photo", e);
              photoFailed = true;
            }
          }
        }
        const nextTasting = saved;
        setLoaded((prev) =>
          prev
            ? {
                ...prev,
                drinks: prev.drinks.map((d) => (d.id === savedDrink.id ? savedDrink : d)),
                tastings: prev.tastings.map((t) => (t.id === nextTasting.id ? nextTasting : t)),
              }
            : prev,
        );
        if (photoFailed) {
          setError("記録は直しましたが、写真を保存できませんでした。通信のよいところで、写真をもう一度選んでください。");
          return false;
        }
        setError(null);
        return true;
      } catch (e) {
        console.error(e);
        reportHandledError("osake/update-tasting", e);
        // reload は成功するとエラーを消すので、失敗はそのあとに出す。
        await reload();
        setError(describeErrorForUser(e, "保存に失敗しました"));
        return false;
      }
    },
    [today, reload, me],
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
      // 先に行を消し、消せたら自分の写真を消す(#492)。家族が付けた写真は、自分では消せない(Storage の権限)。
      const paths = (loadedRef.current?.tastings ?? []).filter((t) => t.drinkId === drinkId && t.createdBy === me && t.photoPath).map((t) => t.photoPath!);
      await deleteDrink(drinkId, paths);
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
  }, [me]);

  /** 記録を1件消す。 */
  const removeTasting = useCallback(async (tastingId: string): Promise<boolean> => {
    try {
      const tasting = loadedRef.current?.tastings.find((t) => t.id === tastingId);
      // 先に行を消し、消せたら写真を消す(#492)。自分の写真だけ(家族の写真は自分では消せない)。
      await deleteTasting(tastingId, tasting?.photoPath && tasting.createdBy === me ? [tasting.photoPath] : []);
      setLoaded((prev) => (prev ? { ...prev, tastings: prev.tastings.filter((t) => t.id !== tastingId) } : prev));
      setError(null);
      return true;
    } catch (e) {
      console.error(e);
      reportHandledError("osake/delete-tasting", e);
      setError(describeErrorForUser(e, "消すのに失敗しました"));
      return false;
    }
  }, [me]);

  return {
    me,
    today,
    loading: authLoading || (!!me && loaded === null),
    signedIn: !!me,
    /** まだ一度も読めずに、読み込みに失敗した(空の一覧を出さない。#529)。 */
    loadFailed: !!me && loadFailed,
    reloadNeeded,
    drinks: loaded?.drinks ?? [],
    tastings: loaded?.tastings ?? [],
    people,
    inGroup: loaded?.inGroup ?? false,
    error,
    setError,
    reload,
    record,
    updateTasting,
    updateDrink,
    toggleShared,
    removeDrink,
    removeTasting,
  };
}

export type { Kind };
