"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { describeErrorForUser } from "@note/core/platform/errors";
import { Balloon } from "@/components/Balloon";
import { PhotoViewer } from "@/components/PhotoViewer";
import { unfulfillDream } from "@/lib/db/dreams";
import { linkLabel, splitPhotos, type DreamPhoto } from "@/lib/db/media";
import { clearFulfillDraft } from "@/lib/dreamDraft";
import { colorOf, emojiOf, fulfilledText, labelText, whenText, type AgePerson, type Dream } from "@/lib/dreams";
import { OFFLINE_UNAVAILABLE, useOffline } from "@/lib/offlineState";
import { handOffDreamDelete } from "@/lib/pendingDreamDelete";
import type { LoadedMedia } from "@/lib/useDreamMedia";

/** 写真を3列で並べる。押すと、その写真から拡大する(§11 Y35)。 */
function PhotoGrid({
  photos,
  urls,
  label,
  onOpen,
}: {
  photos: readonly DreamPhoto[];
  urls: readonly (string | undefined)[];
  label: string;
  onOpen: (index: number) => void;
}) {
  return (
    <ul className="grid grid-cols-3 gap-2" aria-label={label}>
      {photos.map((photo, index) => (
        <li key={photo.id}>
          <button
            type="button"
            onClick={() => onOpen(index)}
            aria-label={`${label}${index + 1}を大きく見る`}
            className="block aspect-square w-full overflow-hidden rounded-xl bg-[var(--surface-2)]"
          >
            {urls[index] && (
              // 署名付き URL なので、next/image の最適化は使わない。
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urls[index]} alt="" className="size-full object-cover" />
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * ゆめの詳細(docs/SPEC.md §6)。上にその風船、下に中身・写真・リンク。削除は家族の誰でもできる(確認つき)。
 * 写真を押すと画面いっぱいに拡大する(§11 Y35)。リンクは別のタブで開く(§8)。
 * まだ叶っていなければ「🎉 叶った!」から叶った画面へ。叶っていれば、タイトルの下に「叶った」の枠
 * (叶った日・感想・感想の写真)を出し、「感想を直す」「まだ叶っていないに戻す」ができる(§7.1。§11 Y39・Y40・Y43)。
 * コメント欄(§7.2。CommentSection)は、comments として受け取り、「叶った!」の下・削除の上に置く。
 */
export function DreamDetail({
  dream,
  people,
  names,
  me,
  media,
  mediaError = null,
  notice = null,
  banner = null,
  onChanged,
  comments,
}: {
  dream: Dream;
  people: readonly AgePerson[];
  names: ReadonlyMap<string, string>;
  me: string;
  /** 写真とリンク。読み込み中は null。 */
  media: LoadedMedia | null;
  mediaError?: string | null;
  /** 保存のあとに知らせること(写真・リンクの一部を保存できなかったとき。§11 Y37)。 */
  notice?: string | null;
  /** 画面の上に出す帯(通信できないときの「前に読めた内容を出しています」。§11 Y56)。 */
  banner?: ReactNode;
  /** 「まだ叶っていない」に戻したあと、ゆめと写真を読み直す。 */
  onChanged?: () => void | Promise<void>;
  /** コメント欄(CommentSection)。 */
  comments?: ReactNode;
}) {
  const router = useRouter();
  const offline = useOffline();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unfulfilling, setUnfulfilling] = useState<"confirm" | "saving" | null>(null);
  const [viewing, setViewing] = useState<{ group: "dream" | "fulfilled"; index: number } | null>(null);
  const { dream: photos, fulfilled: fulfilledPhotos } = splitPhotos(media?.photos ?? []);
  const photoUrls = photos.map((p) => media?.urls.get(p.path));
  const fulfilledUrls = fulfilledPhotos.map((p) => media?.urls.get(p.path));
  const viewerUrls = viewing?.group === "fulfilled" ? fulfilledUrls : photoUrls;
  const isFulfilled = dream.fulfilledOn !== null;

  async function unfulfill() {
    setUnfulfilling("saving");
    setError(null);
    try {
      await unfulfillDream(dream.id);
    } catch (e) {
      console.error(e);
      reportHandledError("save/yume-unfulfill", e);
      setError(describeErrorForUser(e, "戻せませんでした。もう一度お試しください。"));
      setUnfulfilling(null);
      return;
    }
    clearFulfillDraft(me, dream.id);
    await onChanged?.();
    setUnfulfilling(null);
  }

  // 削除は一覧へ戻ってから「元に戻す」を出し、トーストが消えるまで本当の削除を待つ(#517)。
  function remove() {
    setConfirming(false);
    setDeleting(true);
    setError(null);
    handOffDreamDelete({ id: dream.id, title: dream.title, me });
    router.replace("/");
  }

  const tagTone = dream.label === "family" ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "bg-[var(--amber-soft)] text-[var(--amber-text)]";

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
      {banner}
      {notice && (
        <p role="status" className="rounded-xl bg-[var(--amber-soft)] px-4 py-3 text-sm leading-relaxed text-[var(--amber-text)]">
          {notice}
        </p>
      )}
      <article className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 pb-4">
        <div className="relative -mx-4 h-28 overflow-hidden rounded-t-2xl bg-[linear-gradient(180deg,color-mix(in_srgb,var(--accent)_26%,var(--bg)),var(--surface))]">
          <div className="yume-cloud" style={{ left: "16%", top: 22, width: 54, height: 14 }} />
          <span className="absolute bottom-2 left-1/2 -translate-x-1/2">
            <Balloon color={colorOf(dream)} emoji={emojiOf(dream)} motion="floating" />
          </span>
        </div>
        <h2 className="text-xl leading-snug font-bold break-words">{dream.title}</h2>
        {isFulfilled && dream.fulfilledOn && (
          <section aria-label="叶った" className="flex flex-col gap-2 rounded-xl bg-[var(--calm-soft)] px-3.5 py-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[15px] font-bold">🎉 {fulfilledText(dream.fulfilledOn)}</p>
              {!offline && (
                <Link href={`/fulfill?id=${dream.id}`} className="flex-none p-0.5 text-[13px] text-[var(--sub)] underline">
                  感想を直す
                </Link>
              )}
            </div>
            {dream.fulfilledNote && <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{dream.fulfilledNote}</p>}
            {fulfilledPhotos.length > 0 && (
              <PhotoGrid
                photos={fulfilledPhotos}
                urls={fulfilledUrls}
                label="叶ったときの写真"
                onOpen={(index) => setViewing({ group: "fulfilled", index })}
              />
            )}
          </section>
        )}
        <dl className="grid grid-cols-[5.5em_1fr] gap-x-2 gap-y-1.5 text-sm">
          <dt className="text-[13px] font-bold text-[var(--sub)]">いつごろ</dt>
          <dd>{whenText(dream.when, people)}</dd>
          <dt className="text-[13px] font-bold text-[var(--sub)]">誰の夢か</dt>
          <dd>
            <span className={`rounded-full px-2 py-px text-[12px] font-bold ${tagTone}`}>{labelText(dream, names)}</span>
          </dd>
          {dream.memo && (
            <>
              <dt className="text-[13px] font-bold text-[var(--sub)]">メモ</dt>
              <dd className="break-words whitespace-pre-wrap">{dream.memo}</dd>
            </>
          )}
          {media && media.links.length > 0 && (
            <>
              <dt className="text-[13px] font-bold text-[var(--sub)]">リンク</dt>
              <dd>
                <ul className="flex flex-col gap-1">
                  {media.links.map((link) => (
                    <li key={link.id}>
                      <a href={link.url} target="_blank" rel="noopener noreferrer" className="break-all text-[var(--accent-text)] underline">
                        {linkLabel(link)}
                      </a>
                    </li>
                  ))}
                </ul>
              </dd>
            </>
          )}
        </dl>
        {media === null ? (
          <div role="status" aria-busy="true" aria-label="写真とリンクを読み込んでいます" className="h-16 motion-safe:animate-pulse rounded-xl bg-[var(--surface-2)]">
            <span className="sr-only">写真とリンクを読み込んでいます</span>
          </div>
        ) : (
          photos.length > 0 && <PhotoGrid photos={photos} urls={photoUrls} label="写真" onOpen={(index) => setViewing({ group: "dream", index })} />
        )}
        {mediaError && <p className="text-xs text-[var(--danger)]">{mediaError}</p>}
      </article>

      {/* 直す入口を本文にも置く(ヘッダーの「直す」より見つけやすく、押しやすい。#583)。通信できないときは出さない(ヘッダーと同じ)。 */}
      {!offline && (
        <Link
          href={`/edit?id=${dream.id}`}
          className="flex min-h-11 w-full items-center justify-center rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-[15px] font-bold text-[var(--ink)]"
        >
          ✏️ 直す
        </Link>
      )}

      {!isFulfilled &&
        (offline ? (
          <button
            type="button"
            disabled
            title={OFFLINE_UNAVAILABLE}
            className="flex w-full items-center justify-center rounded-full bg-[var(--accent-strong)] px-4 py-3.5 text-base font-bold text-[var(--accent-ink)] opacity-50"
          >
            🎉 叶った!
          </button>
        ) : (
          <Link
            href={`/fulfill?id=${dream.id}`}
            className="flex w-full items-center justify-center rounded-full bg-[var(--accent-strong)] px-4 py-3.5 text-base font-bold text-[var(--accent-ink)] shadow-[0_8px_18px_-8px_var(--shadow)]"
          >
            🎉 叶った!
          </Link>
        ))}
      {offline && <p className="text-center text-xs text-[var(--sub)]">{OFFLINE_UNAVAILABLE}</p>}

      {comments}

      {error && (
        <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}

      {isFulfilled && (
        <button
          type="button"
          onClick={() => setUnfulfilling("confirm")}
          disabled={offline || unfulfilling === "saving" || deleting}
          className="self-center p-2 text-[13px] text-[var(--sub)] underline disabled:opacity-60"
        >
          {unfulfilling === "saving" ? "戻しています…" : "まだ叶っていないに戻す"}
        </button>
      )}
      <button
        type="button"
        onClick={() => setConfirming(true)}
        disabled={offline || deleting || unfulfilling === "saving"}
        className="self-center p-2 text-[13px] text-[var(--danger)] underline disabled:opacity-60"
      >
        {deleting ? "削除しています…" : "このゆめを削除する"}
      </button>
      {viewing !== null && viewing.index < viewerUrls.length && (
        <PhotoViewer
          urls={viewerUrls}
          index={viewing.index}
          onIndexChange={(index) => setViewing({ group: viewing.group, index })}
          onClose={() => setViewing(null)}
        />
      )}
      <ConfirmDialog
        title="まだ叶っていないに戻しますか"
        tone="primary"
        open={unfulfilling === "confirm"}
        message={`「${dream.title}」を、まだ叶っていないに戻しますか?叶った日と感想${fulfilledPhotos.length > 0 ? "、叶ったときの写真" : ""}が消え、元に戻せません。`}
        confirmLabel="戻す"
        onConfirm={() => void unfulfill()}
        onCancel={() => setUnfulfilling(null)}
      />
      <ConfirmDialog
        title="ゆめを削除しますか"
        tone="primary"
        confirmLabel="削除する"
        open={confirming}
        message={`「${dream.title}」を削除しますか?家族の一覧からも消えます。${deleteAlsoText(photos.length + fulfilledPhotos.length > 0, (media?.links.length ?? 0) > 0)}消したすぐあとなら、一覧の「元に戻す」で戻せます。`}
        onConfirm={remove}
        onCancel={() => setConfirming(false)}
      />
    </main>
  );
}

/** 一緒に消えるもの(#516)。 */
function deleteAlsoText(hasPhotos: boolean, hasLinks: boolean): string {
  const parts = ["コメント", hasPhotos ? "写真" : null, hasLinks ? "リンク" : null].filter(Boolean);
  return `${parts.join("・")}も一緒に消えます。`;
}
