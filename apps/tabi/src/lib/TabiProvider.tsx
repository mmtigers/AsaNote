"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useToday } from "@note/core/platform/useToday";
import { getChildren } from "@note/core/family/db/children";
import { getGroupMembers, getMyGroup } from "@note/core/family/db/groups";
import type { Child, GroupMemberProfile } from "@note/core/family/types/group";
import { useAuth } from "@/lib/auth/AuthProvider";
import {
  addPhotoRow, createPlace, deletePlace, deleteVisit, listDisplayNames, listPlaces, markVisited, recordVisit,
  setMyRating, setPlaceShared, updatePlace, uploadPhoto,
} from "@/lib/db/places";
import { ImageResizeError, resizeToJpeg } from "@/lib/imageResize";
import { visitPhotoPath } from "@/lib/photoPath";
import { validateDraft, validateWant, type RecordDraft } from "@/lib/record";
import type { Place, Rating } from "@/lib/types";

export interface Person {
  id: string;
  name: string;
}

/** 新しい場所・記録に使う id。入力の画面を開いたときに決める。 */
export interface RecordIds {
  placeId: string;
  visitId: string;
}

/** 記録に付ける写真と、その並び順(何枚目か。0 から)。 */
export interface PendingPhoto {
  blob: Blob;
  position: number;
}

/** 写真を送った結果(#617)。failed は送れなかった写真(送り直せる)、unreadable は読み込めず縮小できなかった枚数(送り直しても直らない)。 */
export interface PhotoSendResult {
  failed: PendingPhoto[];
  unreadable: number;
}

export interface RecordResult extends PhotoSendResult {
  placeId: string;
  visitId: string;
  before: Place[];
  after: Place[];
  /** 場所を新しく作ったか */
  isNewPlace: boolean;
}

interface Loaded {
  places: Place[];
  names: Map<string, string>;
  members: GroupMemberProfile[];
  children: Child[];
  inGroup: boolean;
}

interface TabiValue {
  me: string | null;
  signedIn: boolean;
  /** 読み込みが終わったか(未ログインのときは true) */
  ready: boolean;
  /** まだ一度も読めずに、読み込みに失敗した(空の一覧を出さない。#529)。 */
  loadFailed: boolean;
  /** 直近の読み込みが失敗した(このときだけ「もう一度読み込む」を出す)。 */
  reloadNeeded: boolean;
  error: string | null;
  setError: (message: string | null) => void;
  today: string;
  places: Place[];
  people: Person[];
  children: Child[];
  inGroup: boolean;
  nameOf: (userId: string) => string;
  reload: () => Promise<Place[]>;
  /** ids は入力の画面ごとに1回決める(保存をやり直しても同じ行になる)。 */
  record: (draft: RecordDraft, photos: Blob[], ids: RecordIds) => Promise<RecordResult | null>;
  /** 送れなかった写真を、同じ記録に送り直す(#617)。 */
  retryPhotos: (placeId: string, visitId: string, photos: PendingPhoto[]) => Promise<PhotoSendResult>;
  addWant: (input: { name: string; gPlaceId?: string | null; country: string; pref: string | null; city: string | null; note: string }) => Promise<boolean>;
  rate: (visitId: string, rating: Rating) => Promise<boolean>;
  toggleShared: (placeId: string, shared: boolean) => Promise<boolean>;
  editPlace: (placeId: string, input: { name: string; country: string; pref: string | null; city: string | null; wantNote?: string | null }) => Promise<boolean>;
  removePlace: (placeId: string) => Promise<boolean>;
  removeVisit: (visitId: string) => Promise<boolean>;
}

const Ctx = createContext<TabiValue | null>(null);

export function useTabi(): TabiValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTabi は TabiProvider の中で使います");
  return v;
}

/** ログイン中の人に見える場所と記録、家族の呼び名。読み込み・エラー・記録の保存を持つ。 */
export function TabiProvider({ children: kids }: { children: ReactNode }) {
  const { session, loading: authLoading } = useAuth();
  const me = session?.user.id ?? null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  // まだ一度も読めずに失敗したか。空のデータで「まだありません」を出さず、読み直しを出す(#529)。
  const [loadFailed, setLoadFailed] = useState(false);
  // 直近の読み込みが失敗したか。帯の「もう一度読み込む」は、このときだけ出す(書き込みの失敗には出さない。#645)。
  const [reloadNeeded, setReloadNeeded] = useState(false);
  // 画面を移ったら、前の画面の失敗の知らせは消す(移った先に残らないように。#515)。
  const pathname = usePathname();
  const [errorPath, setErrorPath] = useState(pathname);
  if (pathname !== errorPath) {
    setErrorPath(pathname);
    setError(null);
  }
  const loadedRef = useRef<Loaded | null>(null);
  useEffect(() => {
    loadedRef.current = loaded;
  }, [loaded]);
  // 開いたまま日付が変わっても、今日を選べるように更新する(#488)
  const today = useToday();

  const fetchAll = useCallback(async (): Promise<Loaded> => {
    const [places, names, group, members, children] = await Promise.all([
      listPlaces(), listDisplayNames(), getMyGroup(), getGroupMembers(), getChildren(),
    ]);
    return { places, names, members, children, inGroup: group !== null };
  }, []);

  const reload = useCallback(async (): Promise<Place[]> => {
    if (!me) return [];
    try {
      const next = await fetchAll();
      setLoaded(next);
      setLoadFailed(false);
      setReloadNeeded(false);
      setError(null);
      return next.places;
    } catch (e) {
      console.error(e);
      reportHandledError("tabi/load", e);
      setError(describeErrorForUser(e, "読み込みに失敗しました"));
      setReloadNeeded(true);
      setLoadFailed((prev) => prev || loadedRef.current === null);
      setLoaded((prev) => prev ?? { places: [], names: new Map(), members: [], children: [], inGroup: false });
      return loadedRef.current?.places ?? [];
    }
  }, [me, fetchAll]);

  useEffect(() => {
    if (authLoading || !me) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ログイン確定後に一度だけ読み込む(setState は非同期の後)
    void reload();
  }, [authLoading, me, reload]);

  const people: Person[] = useMemo(() => {
    if (!me) return [];
    const names = loaded?.names ?? new Map<string, string>();
    const ids = [...(loaded?.members ?? [])].sort((a, b) => a.joined_at.localeCompare(b.joined_at)).map((m) => m.user_id);
    const rest = ids.filter((id) => id !== me);
    return [me, ...rest].map((id) => ({ id, name: id === me ? (names.get(id) ?? "自分") : (names.get(id) ?? "家族") }));
  }, [loaded, me]);

  const nameOf = useCallback((userId: string) => people.find((p) => p.id === userId)?.name ?? "家族", [people]);

  /** 失敗を受け止めて知らせる共通の枠。 */
  const guard = useCallback(
    async <T,>(label: string, fallback: string, fn: () => Promise<T>, onFail?: T): Promise<T | undefined> => {
      try {
        const r = await fn();
        setError(null);
        return r;
      } catch (e) {
        console.error(e);
        reportHandledError(`tabi/${label}`, e);
        setError(describeErrorForUser(e, fallback));
        return onFail;
      }
    },
    [],
  );

  /** 写真は、先に端末で縮小して置いてから行を足す(行があるのに写真が無い、を作らない)。1枚ずつ試し、失敗しても残りは続ける。 */
  const sendPhotos = useCallback(
    async (placeId: string, visitId: string, photos: PendingPhoto[]): Promise<PhotoSendResult> => {
      const failed: PendingPhoto[] = [];
      let unreadable = 0;
      if (!me) return { failed: [...photos], unreadable };
      for (const photo of photos) {
        let jpeg: Blob;
        try {
          jpeg = await resizeToJpeg(photo.blob);
        } catch (e) {
          // 大きすぎる・読めない写真は、送り直しても直らないので分けて数える
          if (e instanceof ImageResizeError) unreadable += 1;
          else {
            failed.push(photo);
            reportHandledError("tabi/photo", e);
          }
          continue;
        }
        try {
          const photoId = crypto.randomUUID();
          const path = visitPhotoPath(me, placeId, visitId, photoId);
          await uploadPhoto(path, jpeg);
          await addPhotoRow({ id: photoId, visitId, path, position: photo.position });
        } catch (e) {
          failed.push(photo);
          reportHandledError("tabi/photo", e);
        }
      }
      return { failed, unreadable };
    },
    [me],
  );

  const retryPhotos = useCallback(
    async (placeId: string, visitId: string, photos: PendingPhoto[]): Promise<PhotoSendResult> => {
      const r = await sendPhotos(placeId, visitId, photos);
      if (r.failed.length < photos.length) await reload();
      return r;
    },
    [sendPhotos, reload],
  );

  const record = useCallback(
    async (draft: RecordDraft, photos: Blob[], ids: RecordIds): Promise<RecordResult | null> => {
      const problem = validateDraft(draft, today);
      if (problem) {
        setError(problem);
        return null;
      }
      if (!me || !draft.rating) return null;
      const before = loadedRef.current?.places ?? [];
      try {
        let placeId: string;
        let isNewPlace = false;
        let visitId: string;
        if (draft.wantedId) {
          placeId = draft.wantedId;
          visitId = await markVisited({
            placeId, visitedOn: draft.visitedOn, withWhom: draft.withWhom, childIds: draft.childIds, memo: draft.memo, rating: draft.rating,
          });
        } else {
          // id は入力の画面ごとに決めたもの(やり直しても同じ行になり、二重にならない。#487)。
          const newPlace = draft.placeId
            ? null
            : { id: ids.placeId, name: draft.name, gPlaceId: draft.gPlaceId, country: draft.country, pref: draft.pref, city: draft.city, shared: draft.shared };
          ({ placeId, visitId } = await recordVisit(newPlace, {
            id: ids.visitId, placeId: draft.placeId ?? ids.placeId, visitedOn: draft.visitedOn, withWhom: draft.withWhom, childIds: draft.childIds, memo: draft.memo, rating: draft.rating,
          }));
          isNewPlace = !draft.placeId;
        }
        // 失敗しても記録は残す。送れなかった写真は、スタンプの画面から送り直せる(#617)。
        const sent = await sendPhotos(placeId, visitId, photos.map((blob, position) => ({ blob, position })));
        const after = await reload();
        return { placeId, visitId, before, after, isNewPlace, ...sent };
      } catch (e) {
        console.error(e);
        reportHandledError("tabi/record", e);
        // reload は成功するとエラーを消すので、失敗はそのあとに出す。
        await reload();
        setError(describeErrorForUser(e, "保存に失敗しました"));
        return null;
      }
    },
    [today, me, reload, sendPhotos],
  );

  const addWant = useCallback(
    async (input: { name: string; gPlaceId?: string | null; country: string; pref: string | null; city: string | null; note: string }) => {
      const problem = validateWant(input);
      if (problem) {
        setError(problem);
        return false;
      }
      const ok = await guard("want", "保存に失敗しました", async () => {
        await createPlace({ name: input.name, gPlaceId: input.gPlaceId, country: input.country, pref: input.pref, city: input.city, wanted: true, wantNote: input.note, shared: true });
        return true;
      });
      if (ok) await reload();
      return ok === true;
    },
    [guard, reload],
  );

  const rate = useCallback(
    async (visitId: string, rating: Rating) => {
      const ok = await guard("rate", "評価の保存に失敗しました", async () => {
        await setMyRating(visitId, rating);
        return true;
      });
      if (ok) await reload();
      return ok === true;
    },
    [guard, reload],
  );

  const toggleShared = useCallback(
    async (placeId: string, shared: boolean) => {
      const ok = await guard("share", "共有の切り替えに失敗しました", async () => {
        await setPlaceShared(placeId, shared);
        return true;
      });
      if (ok) setLoaded((prev) => (prev ? { ...prev, places: prev.places.map((p) => (p.id === placeId ? { ...p, shared } : p)) } : prev));
      return ok === true;
    },
    [guard],
  );

  const editPlace = useCallback(
    async (placeId: string, input: { name: string; country: string; pref: string | null; city: string | null; wantNote?: string | null }) => {
      if (!input.name.trim()) {
        setError("場所の名前を入力してください");
        return false;
      }
      if (input.country === "JP" && !input.pref) {
        setError("都道府県を選んでください");
        return false;
      }
      const ok = await guard("edit-place", "保存に失敗しました", async () => {
        await updatePlace(placeId, input);
        return true;
      });
      if (ok) await reload();
      return ok === true;
    },
    [guard, reload],
  );

  const removePlace = useCallback(
    async (placeId: string) => {
      // 先に行を消し、消せたら自分の写真を消す(#492)。家族が付けた写真は、自分では消せない(Storage の権限)。
      const paths = (loadedRef.current?.places.find((p) => p.id === placeId)?.visits ?? []).filter((v) => v.createdBy === me).flatMap((v) => v.photoPaths);
      const ok = await guard("delete-place", "消すのに失敗しました", async () => {
        await deletePlace(placeId, paths);
        return true;
      });
      if (ok) setLoaded((prev) => (prev ? { ...prev, places: prev.places.filter((p) => p.id !== placeId) } : prev));
      return ok === true;
    },
    [guard, me],
  );

  const removeVisit = useCallback(
    async (visitId: string) => {
      const paths = (loadedRef.current?.places.flatMap((p) => p.visits) ?? []).find((v) => v.id === visitId)?.photoPaths ?? [];
      const ok = await guard("delete-visit", "消すのに失敗しました", async () => {
        // 先に行を消し、消せたら写真を消す(#492。記録の写真は、記録を付けた本人のもの)。
        await deleteVisit(visitId, paths);
        return true;
      });
      if (ok) await reload();
      return ok === true;
    },
    [guard, reload],
  );

  const value: TabiValue = {
    me,
    signedIn: !!me,
    ready: !authLoading && (!me || loaded !== null),
    loadFailed: !!me && loadFailed,
    reloadNeeded,
    error,
    setError,
    today,
    places: loaded?.places ?? [],
    people,
    children: loaded?.children ?? [],
    inGroup: loaded?.inGroup ?? false,
    nameOf,
    reload,
    record,
    retryPhotos,
    addWant,
    rate,
    toggleShared,
    editPlace,
    removePlace,
    removeVisit,
  };
  return <Ctx.Provider value={value}>{kids}</Ctx.Provider>;
}
