"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TOAST_WITH_ACTION_DURATION_MS, useDismissToast, useToast } from "./Toast";

// 消した直後に「元に戻す」を出す、共通の仕組み(#517)。DB の表を変えずに戻せるよう、
// 画面からはすぐ消し(`hidden` に入れるか `hide` を呼ぶ)、本当の削除(`commit`。DB・写真)は、
// 「元に戻す」のトーストが消えるまで待つ。
//
// - 「元に戻す」を押したら、`commit` は呼ばない(DB から消えていないので、別の端末にも残る)。
// - トーストが消えたら(約5秒)、`commit` を呼んで確定する。
// - 次の削除をしたとき(前のトーストが入れ替わって押せなくなる)、画面を離れたとき(アンマウント)、
//   アプリを閉じる・裏へ回したとき(pagehide・visibilitychange)は、その時点で確定する。
// - `commit` が失敗したら、画面に戻し(`restore`)、`onError` で知らせる。

export const UNDO_LABEL = "元に戻す";

export interface UndoableDeleteRequest<K> {
  /** 消すものの id。`hidden` に入る。 */
  key: K;
  /** 本当に消す処理。トーストが消えたとき・確定するときに1度だけ呼ぶ。 */
  commit: () => Promise<unknown> | void;
  /** トーストの文(例「記録を消しました」)。 */
  message: string;
  /** 画面から消す処理(`hidden` を使わず、呼び出し側の状態から外すとき)。 */
  hide?: () => void;
  /** 画面に戻す処理(「元に戻す」と、確定に失敗したとき)。 */
  restore?: () => void;
  /** 確定に失敗したとき。 */
  onError?: (error: unknown) => void;
}

interface Pending<K> {
  request: UndoableDeleteRequest<K>;
  timer: ReturnType<typeof setTimeout>;
  toastId: number;
}

export interface UndoableDelete<K> {
  /** 画面から隠している(まだ確定していない)もの。一覧はこれを除いて出す。 */
  hidden: ReadonlySet<K>;
  /** 消す(画面からすぐ消し、「元に戻す」を出す)。 */
  remove: (request: UndoableDeleteRequest<K>) => void;
  /** 待っている削除を、いま確定する(画面を移る前など)。 */
  flush: () => Promise<void>;
}

export function useUndoableDelete<K = string>({ undoneMessage = "元に戻しました" }: { undoneMessage?: string } = {}): UndoableDelete<K> {
  const toast = useToast();
  const dismissToast = useDismissToast();
  const [hidden, setHidden] = useState<ReadonlySet<K>>(() => new Set());
  const pending = useRef<Pending<K> | null>(null);

  const unhide = useCallback((key: K) => {
    setHidden((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }, []);

  const commitNow = useCallback(
    async (entry: Pending<K>, { mounted }: { mounted: boolean }) => {
      const { request } = entry;
      try {
        await request.commit();
      } catch (error) {
        if (mounted) request.restore?.();
        request.onError?.(error);
      } finally {
        if (mounted) unhide(request.key);
      }
    },
    [unhide]
  );

  const takePending = useCallback(() => {
    const entry = pending.current;
    if (!entry) return null;
    pending.current = null;
    clearTimeout(entry.timer);
    return entry;
  }, []);

  const flushPending = useCallback(
    async (mounted: boolean) => {
      const entry = takePending();
      if (!entry) return;
      // 「元に戻す」を押せなくなったので、ボタンの残ったトーストを閉じる。
      dismissToast(entry.toastId);
      await commitNow(entry, { mounted });
    },
    [commitNow, dismissToast, takePending]
  );

  const flush = useCallback(() => flushPending(true), [flushPending]);

  const remove = useCallback(
    (request: UndoableDeleteRequest<K>) => {
      // 前の削除のトーストは入れ替わって押せなくなるので、先に確定する。
      const previous = takePending();
      if (previous) void commitNow(previous, { mounted: true });

      setHidden((prev) => new Set(prev).add(request.key));
      request.hide?.();

      const entry: Pending<K> = {
        request,
        toastId: 0,
        timer: setTimeout(() => {
          if (pending.current === entry) {
            pending.current = null;
            void commitNow(entry, { mounted: true });
          }
        }, TOAST_WITH_ACTION_DURATION_MS),
      };
      pending.current = entry;
      entry.toastId = toast(request.message, {
        action: {
          label: UNDO_LABEL,
          onClick: () => {
            if (pending.current !== entry) return;
            pending.current = null;
            clearTimeout(entry.timer);
            unhide(request.key);
            request.restore?.();
            toast(undoneMessage);
          },
        },
      });
    },
    [commitNow, takePending, toast, undoneMessage, unhide]
  );

  // 画面を離れた・アプリを閉じる(裏へ回した)ときは、その時点で確定する。
  useEffect(() => {
    const onHide = () => void flushPending(true);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") onHide();
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
      void flushPending(false);
    };
  }, [flushPending]);

  return useMemo(() => ({ hidden, remove, flush }), [hidden, remove, flush]);
}
