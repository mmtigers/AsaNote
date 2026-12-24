"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useToast } from "@note/core/platform/components/Toast";
import { useUndoableDelete } from "@note/core/platform/components/UndoableDelete";
import { useAuth } from "@/lib/auth/AuthProvider";
import { addCheck, addItem, addPreset, deleteCheck, deleteItem, loadItems, saveMemo, setCheckDone, updateItem, type NewItem } from "@/lib/db/items";
import type { Preset } from "@/lib/presets";
import { isComplete, type Check, type Item } from "@/lib/progress";
import { parseDateInputValue, toDateInputValue } from "@note/core/platform/date";
import { useToday } from "@note/core/platform/useToday";

export interface Now {
  year: number;
  month: number;
  today: string;
}

export function nowOf(date = new Date()): Now {
  return { year: date.getFullYear(), month: date.getMonth() + 1, today: toDateInputValue(date) };
}

/** ログイン中の人に見える項目と、いまの年月。読み込み・エラー・読み直しを持つ。 */
export function useIe() {
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user.id ?? null;
  const [items, setItems] = useState<Item[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // まだ一度も読めずに失敗したか。空の項目で初期項目の案内を出さず、読み直しを出す(#642)。
  const [loadFailed, setLoadFailed] = useState(false);
  const loadedOnce = useRef(false);
  // 直近の読み込みが失敗したか。帯の「もう一度読み込む」は、このときだけ出す(書き込みの失敗には出さない。#645)。
  const [reloadNeeded, setReloadNeeded] = useState(false);
  // 開いたまま日付・年が変わっても追いつく(#488)。年が変わると reload が変わり、新しい年を読み込む。
  const today = useToday();
  const now = useMemo<Now>(() => nowOf(parseDateInputValue(today)), [today]);

  const reload = useCallback(async () => {
    if (!userId) return;
    try {
      setItems(await loadItems(now.year));
      loadedOnce.current = true;
      setLoadFailed(false);
      setReloadNeeded(false);
      setError(null);
    } catch (e) {
      console.error(e);
      reportHandledError("ie/load", e);
      setError(describeErrorForUser(e, "読み込みに失敗しました"));
      setReloadNeeded(true);
      if (!loadedOnce.current) setLoadFailed(true);
    } finally {
      setLoaded(true);
    }
  }, [userId, now.year]);

  useEffect(() => {
    if (authLoading || !userId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ログイン確定後に一度だけ読み込む(setState は非同期の後)
    void reload();
  }, [authLoading, userId, reload]);

  // 書き込みの共通の形: 失敗したらエラーを出し、サーバーの状態に読み直す。
  const run = useCallback(
    async (fn: () => Promise<void>, fallback: string): Promise<boolean> => {
      // 前の失敗の知らせは、次の操作で消す(シートの中に古い失敗が残らないように。#515)。
      setError(null);
      try {
        await fn();
        return true;
      } catch (e) {
        console.error(e);
        reportHandledError("ie/write", e);
        // reload は成功するとエラーを消すので、失敗はそのあとに出す。
        await reload();
        setError(describeErrorForUser(e, fallback));
        return false;
      }
    },
    [reload],
  );

  // 完了の知らせは、レイアウトにある共通のトースト(#524)。
  const flash = useToast();

  // チェック項目の「✕」は確認なしですぐ消し、「元に戻す」を出す。サーバーの削除はトーストが消えるまで待つ(#517)。
  const undoable = useUndoableDelete<string>();

  const patch = useCallback((id: string, fn: (item: Item) => Item) => setItems((list) => list.map((i) => (i.id === id ? fn(i) : i))), []);

  const actions = {
    /** 済み/まだ を切り替える。すぐ画面に出し、あとでサーバーへ送る。 */
    async toggle(check: Check) {
      if (!userId) return;
      const done = !check.doneOn;
      const before = items.find((i) => i.id === check.itemId);
      const flip = (i: Item): Item => ({
        ...i,
        checks: i.checks.map((c) => (c.id === check.id ? { ...c, doneOn: done ? now.today : null, doneBy: done ? userId : null } : c)),
      });
      patch(check.itemId, flip);
      if (before && done && isComplete(flip(before), check.year)) flash("全部そろいました");
      await run(() => setCheckDone(check.id, done, userId, now.today), "チェックの更新に失敗しました");
    },
    async addCheck(item: Item, text: string): Promise<boolean> {
      return run(async () => {
        const created = await addCheck(item, now.year, text);
        patch(item.id, (i) => ({ ...i, checks: [...i.checks, created] }));
      }, "チェックの追加に失敗しました");
    },
    removeCheck(check: Check) {
      undoable.remove({
        key: check.id,
        message: `「${check.text}」を消しました`,
        hide: () => patch(check.itemId, (i) => ({ ...i, checks: i.checks.filter((c) => c.id !== check.id) })),
        // 並びは sort で決まるので、足し戻せば元の位置に戻る。
        restore: () => patch(check.itemId, (i) => (i.checks.some((c) => c.id === check.id) ? i : { ...i, checks: [...i.checks, check] })),
        // 失敗したときは run がエラーを出し、サーバーの状態に読み直す。
        commit: () => run(() => deleteCheck(check.id), "チェックの削除に失敗しました"),
      });
    },
    async saveMemo(item: Item, year: number, body: string): Promise<boolean> {
      const text = body.trim();
      patch(item.id, (i) => {
        const memos = { ...i.memos };
        if (text) memos[year] = text;
        else delete memos[year];
        return { ...i, memos };
      });
      // 自動で保存するので、保存できたことを知らせる(#524)。
      const ok = await run(() => saveMemo(item.id, year, body), "メモの保存に失敗しました");
      if (ok) flash("保存しました");
      return ok;
    },
    async changeItem(item: Item, values: { title: string; month: number }): Promise<boolean> {
      const ok = await run(() => updateItem(item.id, values), "項目の更新に失敗しました");
      if (ok) {
        patch(item.id, (i) => ({ ...i, title: values.title.trim() || i.title, month: values.month }));
        flash("保存しました");
      }
      return ok;
    },
    async removeItem(item: Item): Promise<boolean> {
      const ok = await run(() => deleteItem(item.id), "項目の削除に失敗しました");
      if (ok) setItems((list) => list.filter((i) => i.id !== item.id));
      return ok;
    },
    async createItem(input: NewItem): Promise<Item | null> {
      let created: Item | null = null;
      const ok = await run(async () => {
        created = await addItem(input, now.year);
        const made = created;
        // やり直しのとき、失敗のあとの読み直しで同じ項目が一覧に入っていることがある(#487)。
        setItems((list) => [...list.filter((i) => i.id !== made.id), made]);
      }, "項目の追加に失敗しました");
      return ok ? created : null;
    },
    async createPresets(presets: readonly Preset[]): Promise<boolean> {
      return run(async () => {
        const made: Item[] = [];
        for (const p of presets) made.push(await addPreset(p, now.year));
        setItems((list) => [...list, ...made]);
      }, "項目の追加に失敗しました");
    },
  };

  return {
    actions,
    loading: authLoading || (!!userId && !loaded),
    signedIn: !!userId,
    userId,
    items,
    setItems,
    error,
    /** まだ一度も読めずに、読み込みに失敗した(初期項目の案内を出さない。#642)。 */
    loadFailed: !!userId && loadFailed,
    reloadNeeded,
    setError,
    reload,
    now,
  };
}
