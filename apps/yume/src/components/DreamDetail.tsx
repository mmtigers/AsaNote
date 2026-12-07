"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { describeErrorForUser } from "@note/core/platform/errors";
import { Balloon } from "@/components/Balloon";
import { PhotoViewer } from "@/components/PhotoViewer";
import { deleteDream } from "@/lib/db/dreams";
import { linkLabel } from "@/lib/db/media";
import { clearDreamDraft } from "@/lib/dreamDraft";
import { colorOf, emojiOf, labelText, whenText, type AgePerson, type Dream } from "@/lib/dreams";
import type { LoadedMedia } from "@/lib/useDreamMedia";

/**
 * ゆめの詳細(docs/SPEC.md §6)。上にその風船、下に中身・写真・リンク。削除は家族の誰でもできる(確認つき)。
 * 写真を押すと画面いっぱいに拡大する(§11 Y35)。リンクは別のタブで開く(§8)。
 * 叶った(§13 の 8)、コメント(9)は、これから足す。
 */
export function DreamDetail({
  dream,
  people,
  names,
  me,
  media,
  mediaError = null,
  notice = null,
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
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const photos = media?.photos ?? [];
  const photoUrls = photos.map((p) => media?.urls.get(p.path));

  async function remove() {
    setConfirming(false);
    setDeleting(true);
    setError(null);
    try {
      await deleteDream(dream.id);
    } catch (e) {
      console.error(e);
      reportHandledError("delete/yume-item", e);
      setError(describeErrorForUser(e, "削除できませんでした。もう一度お試しください。"));
      setDeleting(false);
      return;
    }
    clearDreamDraft(me, dream.id);
    router.replace("/");
  }

  const tagTone = dream.label === "family" ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-[var(--amber-soft)] text-[var(--amber)]";

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
      {notice && (
        <p role="status" className="rounded-xl bg-[var(--amber-soft)] px-4 py-3 text-sm leading-relaxed text-[var(--amber)]">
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
        <dl className="grid grid-cols-[5.5em_1fr] gap-x-2 gap-y-1.5 text-sm">
          <dt className="text-[13px] font-bold text-[var(--sub)]">いつごろ</dt>
          <dd>{whenText(dream.when, people)}</dd>
          <dt className="text-[13px] font-bold text-[var(--sub)]">誰の夢か</dt>
          <dd>
            <span className={`rounded-full px-2 py-px text-[11px] font-bold ${tagTone}`}>{labelText(dream, names)}</span>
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
                      <a href={link.url} target="_blank" rel="noopener noreferrer" className="break-all text-[var(--accent)] underline">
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
          <div className="h-16 animate-pulse rounded-xl bg-[var(--surface-2)]" aria-label="写真とリンクを読み込んでいます" />
        ) : (
          photos.length > 0 && (
            <ul className="grid grid-cols-3 gap-2" aria-label="写真">
              {photos.map((photo, index) => (
                <li key={photo.id}>
                  <button
                    type="button"
                    onClick={() => setViewing(index)}
                    aria-label={`写真${index + 1}を大きく見る`}
                    className="block aspect-square w-full overflow-hidden rounded-xl bg-[var(--surface-2)]"
                  >
                    {photoUrls[index] && (
                      // 署名付き URL なので、next/image の最適化は使わない。
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={photoUrls[index]} alt="" className="size-full object-cover" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )
        )}
        {mediaError && <p className="text-xs text-[var(--holiday)]">{mediaError}</p>}
      </article>

      {error && (
        <p role="alert" className="rounded-xl bg-[var(--holiday-soft)] px-4 py-3 text-sm text-[var(--holiday)]">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => setConfirming(true)}
        disabled={deleting}
        className="self-center p-2 text-[13px] text-[var(--holiday)] underline disabled:opacity-60"
      >
        {deleting ? "削除しています…" : "このゆめを削除する"}
      </button>
      {viewing !== null && viewing < photos.length && (
        <PhotoViewer urls={photoUrls} index={viewing} onIndexChange={setViewing} onClose={() => setViewing(null)} />
      )}
      <ConfirmDialog
        open={confirming}
        message={`「${dream.title}」を削除しますか?家族の一覧からも消え、元に戻せません。`}
        onConfirm={() => void remove()}
        onCancel={() => setConfirming(false)}
      />
    </main>
  );
}
