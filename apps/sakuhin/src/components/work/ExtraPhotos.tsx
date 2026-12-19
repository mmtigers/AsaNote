"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import {
  MAX_WORK_PHOTOS,
  addWorkPhoto,
  deleteWorkPhoto,
  getPhotoUrls,
  listWorkPhotos,
  type WorkPhoto,
} from "@/lib/db/works";
import { ImageError, prepareExtraPhoto } from "@/lib/image/canvas";

// 作品の補足写真(最大3枚。docs/SPEC.md §5.10)。額縁に入れる写真とは別に、作品といっしょに残したい写真
// (例: 絵を持った子どもの写真)。補正はせず、撮ったまま。タップで大きく見られる。
export function ExtraPhotos({ workId }: { workId: string }) {
  const [photos, setPhotos] = useState<WorkPhoto[] | null>(null);
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<WorkPhoto | null>(null);
  const [pendingDelete, setPendingDelete] = useState<WorkPhoto | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function load(): Promise<void> {
    const list = await listWorkPhotos(workId);
    setPhotos(list);
    try {
      setUrls(await getPhotoUrls(list.map((p) => p.imagePath)));
    } catch (e) {
      console.error(e);
      reportHandledError("sakuhin/extra-photo-urls", e);
    }
  }

  useEffect(() => {
    let cancelled = false;
    listWorkPhotos(workId).then(
      async (list) => {
        if (cancelled) return;
        setPhotos(list);
        try {
          const map = await getPhotoUrls(list.map((p) => p.imagePath));
          if (!cancelled) setUrls(map);
        } catch (e) {
          console.error(e);
          reportHandledError("sakuhin/extra-photo-urls", e);
        }
      },
      (e: unknown) => {
        console.error(e);
        reportHandledError("list/sakuhin-work-photos", e);
        if (!cancelled) {
          setPhotos([]);
          setError(describeErrorForUser(e, "補足写真を読み込めませんでした"));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [workId]);

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      await addWorkPhoto(workId, await prepareExtraPhoto(file));
      await load();
    } catch (e) {
      console.error(e);
      if (e instanceof ImageError) {
        setError(e.reason === "too-large" ? "写真が大きすぎて読み込めません(40MB まで)。別の写真を選んでください。" : "この写真は読み込めませんでした。別の写真を選んでください。");
      } else {
        reportHandledError("sakuhin/add-work-photo", e);
        setError(describeErrorForUser(e, "補足写真を追加できませんでした"));
      }
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    setError(null);
    setBusy(true);
    try {
      await deleteWorkPhoto(target);
      await load();
    } catch (e) {
      console.error(e);
      reportHandledError("sakuhin/delete-work-photo", e);
      setError(describeErrorForUser(e, "補足写真を削除できませんでした"));
    } finally {
      setBusy(false);
    }
  }

  const count = photos?.length ?? 0;

  return (
    <section className="flex flex-col gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3.5" aria-label="補足写真">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[13px] font-bold">
          補足写真<span className="ml-1.5 text-xs font-medium text-[var(--sub)]">{count} / {MAX_WORK_PHOTOS}</span>
        </h2>
        {photos && count < MAX_WORK_PHOTOS && (
          <>
            <input ref={inputRef} type="file" accept="image/*" hidden aria-label="補足写真を選ぶ" onChange={(e) => void onFile(e)} />
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-xs font-bold disabled:opacity-60"
            >
              {busy ? "保存中…" : "＋ 写真を足す"}
            </button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
          {error}
        </p>
      )}
      {photos && count === 0 && (
        <p className="text-xs leading-relaxed text-[var(--sub)]">作品を持った子どもの写真など、いっしょに残したい写真を3枚まで足せます。</p>
      )}
      {count > 0 && (
        <ul className="grid grid-cols-3 gap-2">
          {photos?.map((photo, i) => {
            const url = urls.get(photo.imagePath);
            return (
              <li key={photo.id} className="relative aspect-square overflow-hidden rounded-xl bg-[var(--surface-2)]">
                {url ? (
                  <button type="button" onClick={() => setViewing(photo)} aria-label={`補足写真 ${i + 1} を大きく見る`} className="block h-full w-full">
                    {/* eslint-disable-next-line @next/next/no-img-element -- 署名付き URL の写真(最適化の対象にしない) */}
                    <img src={url} alt={`補足写真 ${i + 1}`} className="h-full w-full object-cover" />
                  </button>
                ) : (
                  <span className="grid h-full w-full place-items-center text-[12px] text-[var(--sub)]">読み込めません</span>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingDelete(photo)}
                  aria-label={`補足写真 ${i + 1} を削除`}
                  className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/55 text-xs text-white disabled:opacity-60"
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {viewing && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="補足写真"
          onClick={() => setViewing(null)}
          className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-4"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- 署名付き URL の写真(最適化の対象にしない) */}
          <img src={urls.get(viewing.imagePath)} alt="補足写真(拡大)" className="max-h-full max-w-full object-contain" />
          <button type="button" onClick={() => setViewing(null)} className="absolute right-4 top-4 rounded-full bg-white/90 px-3.5 py-1.5 text-sm font-bold text-black">
            とじる
          </button>
        </div>
      )}

      <ConfirmDialog
        title="補足写真を削除しますか"
        tone="danger"
        open={pendingDelete !== null}
        message="この補足写真を削除しますか？元に戻せません。"
        confirmLabel="削除する"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </section>
  );
}
