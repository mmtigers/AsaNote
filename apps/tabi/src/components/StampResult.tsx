"use client";

import { useRef, useState } from "react";
import { useModalBehavior } from "@note/core/platform/components/Dialog";
import { prefName, REGIONS, regionIndexOfPref } from "@note/core/map/japan";
import { Stamp } from "@/components/Stamp";
import { regionProgress, newlyEarned } from "@/lib/badges";
import { itemsHitBy, collectionProgress } from "@/lib/collections";
import { visitCount } from "@/lib/places";
import { stampTilt } from "@/lib/stamps";
import type { RecordResult } from "@/lib/TabiProvider";

type Props = {
  result: RecordResult;
  me: string;
  onBook: () => void;
  onClose: () => void;
  /** 送れなかった写真(result.failed)を送り直す(#617)。全部送れたら true。 */
  onRetryPhotos?: () => Promise<boolean>;
};

/**
 * スタンプを押す演出(docs/SPEC.md §5.5)。保存したあと、全画面で大きなスタンプが押され、新しいスタンプ・称号・枠を知らせる。
 * 写真を送れなかったときは、その枚数と「写真をもう一度送る」を出す(#617)。
 */
export function StampResult(props: Props) {
  const place = props.result.after.find((p) => p.id === props.result.placeId);
  if (!place) return null;
  return <StampResultBody {...props} />;
}

function StampResultBody({ result, me, onBook, onClose, onRetryPhotos }: Props) {
  const [sending, setSending] = useState(false);
  const [sentAll, setSentAll] = useState(false);
  const retry = async () => {
    if (!onRetryPhotos || sending) return;
    setSending(true);
    const ok = await onRetryPhotos();
    setSending(false);
    setSentAll(ok);
  };
  // 開いたらとじるへフォーカスを移し、Tab を中に閉じ込め、Esc で閉じる(#525)。
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useModalBehavior(panelRef, { onClose, initialFocusRef: closeRef });
  const place = result.after.find((p) => p.id === result.placeId)!;
  const n = visitCount(place);
  const prefFirst =
    place.country === "JP" && !!place.pref && !result.before.some((p) => p.id !== place.id && !p.wanted && p.visits.length > 0 && p.country === "JP" && p.pref === place.pref);
  const regionIdx = regionIndexOfPref(place.pref);
  const regionNow = regionProgress(result.after)[regionIdx];
  const badges = newlyEarned(result.before, result.after, me);
  const hits = itemsHitBy(place).filter((h) => collectionProgress(h.collection, result.after).done > collectionProgress(h.collection, result.before).done);
  return (
    <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="スタンプを押しました" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 overflow-auto bg-[var(--paper)] px-6 py-8 text-center">
      <p className="hand text-[22px]">{n <= 1 ? "あたらしいスタンプ" : `${n}回目のスタンプ`}</p>
      <div className="stamp-press" style={{ ["--tilt" as string]: `${stampTilt(place.id)}deg` }}>
        <Stamp place={place} me={me} size={180} />
      </div>
      {prefFirst && regionNow && (
        <div className="rounded-xl bg-[var(--accent-soft)] px-4 py-2 text-sm">
          <b>{prefName(place.pref)}の枠が埋まりました!</b>
          <div className="text-[13px] text-[var(--sub)]">
            {REGIONS[regionIdx]?.name} {regionNow.done} / {regionNow.total}
            {regionNow.done === regionNow.total ? "　🎉 コンプリート!" : `(あと${regionNow.total - regionNow.done})`}
          </div>
        </div>
      )}
      {hits.map((h) => {
        const pr = collectionProgress(h.collection, result.after);
        return (
          <div key={h.collection.id + h.item[0]} className="rounded-xl bg-[var(--accent-soft)] px-4 py-2 text-sm">
            <b>{h.collection.icon} {h.collection.name}の枠が埋まりました!</b>
            <div className="text-[13px] text-[var(--sub)]">{h.item[0]}・{pr.done} / {pr.total}{pr.done === pr.total ? " 🎉 コンプリート!" : ""}</div>
          </div>
        );
      })}
      {badges.length > 0 && (
        <div className="rounded-xl bg-[var(--amber-soft)] px-4 py-2 text-sm">
          <b>🏅 称号をゲット!</b>
          <ul className="mt-1 text-[13px]">
            {badges.map((b) => (
              <li key={b.id}>{b.icon} {b.name}</li>
            ))}
          </ul>
        </div>
      )}
      <div role="status" className="flex flex-col items-center gap-2 empty:hidden">
        {result.failed.length > 0 && <p className="text-[13px] text-[var(--danger)]">写真{result.failed.length}枚を送れませんでした(記録は保存しました)。</p>}
        {result.unreadable > 0 && <p className="text-[13px] text-[var(--danger)]">写真{result.unreadable}枚は、大きすぎるか形式が合わず、読み込めませんでした。</p>}
        {sentAll && <p className="text-[13px]">写真を送りました。</p>}
      </div>
      {result.failed.length > 0 && onRetryPhotos && (
        <button type="button" onClick={() => void retry()} disabled={sending} className="h-12 w-full max-w-xs rounded-xl border border-[var(--accent)] bg-[var(--surface)] font-bold text-[var(--accent-text)] disabled:opacity-60">
          {sending ? "送っています…" : "📷 写真をもう一度送る"}
        </button>
      )}
      <div className="mt-2 flex w-full max-w-xs flex-col gap-2">
        <button type="button" onClick={onBook} className="h-12 rounded-xl bg-[var(--accent-strong)] font-bold text-[var(--accent-ink)]">📒 スタンプ帳を見る</button>
        <button ref={closeRef} type="button" onClick={onClose} className="h-12 rounded-xl border border-[var(--line)] bg-[var(--surface)] font-bold">とじる</button>
      </div>
    </div>
  );
}
