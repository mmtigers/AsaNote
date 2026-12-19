"use client";

import { TAP_AREA_44 } from "@note/core/platform/tapTarget";
import { useEffect, useRef, useState } from "react";
import { PHOTO_MAX_PER_RECORD } from "@/constants/choices";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import type { LocalPhoto } from "@/lib/db/localDb";
import { addPhoto, getPhotoUrl, PhotoLimitError, removePhoto, useRecordPhotos } from "@/lib/db/photos";

function PhotoThumb({ photo, removed, onRemove, onRestore }: { photo: LocalPhoto; removed: boolean; onRemove: () => void; onRestore: () => void }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let revoke: string | null = null;
    getPhotoUrl(photo)
      .then((result) => {
        if (!result) return;
        if (!active) {
          if (result.revoke) URL.revokeObjectURL(result.url);
          return;
        }
        if (result.revoke) revoke = result.url;
        setUrl(result.url);
      })
      .catch((error: unknown) => {
        reportHandledError("photo/thumb", error);
      });
    return () => {
      active = false;
      if (revoke) URL.revokeObjectURL(revoke);
    };
  }, [photo]);

  return (
    // 角の × の当たり判定(44px)が写真の外へはみ出せるよう、角丸は写真に付けて、枠の overflow-hidden は付けない(#527)。
    <div className="relative aspect-square rounded-xl bg-[var(--surface-2)]">
      {/* eslint-disable-next-line @next/next/no-img-element -- blob: / 署名付きURLの写真で、next/image の最適化対象ではない */}
      {url && <img src={url} alt="添付した写真" className={`h-full w-full rounded-xl object-cover ${removed ? "opacity-40" : ""}`} />}
      {removed ? (
        // 外す印だけ付けた写真。保存を押すまでは消さない(保存せずに戻れば残る。#516)。
        <button
          type="button"
          onClick={onRestore}
          aria-label="写真を外すのをやめる"
          className="absolute inset-x-1 bottom-1 min-h-9 rounded-full bg-black/70 text-xs font-bold text-white"
        >
          ↩ 元に戻す
        </button>
      ) : (
        <button
          type="button"
          onClick={onRemove}
          aria-label="写真を外す"
          className={`absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-base leading-none text-white ${TAP_AREA_44}`}
        >
          ×
        </button>
      )}
    </div>
  );
}

// メモ欄に添付する写真の一覧と追加ボタン。追加した時点で縮小して端末に保存する
// (記録の保存を待たない)。上限は 1 日 PHOTO_MAX_PER_RECORD 枚。
// 保存済みの記録にあった写真(keepIds)の「×」は、外す印を付けるだけ(removedIds)。消すのは記録を保存したとき(#516)。
// 今回追加した写真は、まだ記録に入っていないので、「×」ですぐ消す。
export function PhotoStrip({
  recordId,
  keepIds = [],
  removedIds = [],
  onRemovedChange,
}: {
  recordId: string;
  keepIds?: readonly string[];
  removedIds?: readonly string[];
  onRemovedChange?: (ids: string[]) => void;
}) {
  const photos = useRecordPhotos(recordId);
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const count = photos?.length ?? 0;

  async function onPick(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);
    setBusy(true);
    try {
      for (const file of Array.from(files)) {
        await addPhoto(recordId, file);
      }
    } catch (e) {
      // 上限は想定どおりの案内なので記録しない。それ以外(縮小・保存の失敗)は原因を残す(#213)。
      if (!(e instanceof PhotoLimitError)) reportHandledError("photo/process", e);
      setError(e instanceof PhotoLimitError ? e.message : describeErrorForUser(e, "写真を追加できませんでした"));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div>
      {count > 0 && (
        <div className="mb-2 grid grid-cols-3 gap-2">
          {photos?.map((p) => (
            <PhotoThumb
              key={p.id}
              photo={p}
              removed={removedIds.includes(p.id)}
              onRemove={() => {
                if (keepIds.includes(p.id) && onRemovedChange) onRemovedChange([...removedIds, p.id]);
                else void removePhoto(p.id);
              }}
              onRestore={() => onRemovedChange?.(removedIds.filter((id) => id !== p.id))}
            />
          ))}
        </div>
      )}
      {count < PHOTO_MAX_PER_RECORD && (
        // 入力は見た目だけ隠す(sr-only)。hidden だと Tab で移れず、読み上げからも押せない(#569)。
        // フォーカスの枠は、入力が受けたフォーカスを label に出す(has-[:focus-visible])。
        <label className="block cursor-pointer rounded-2xl border border-dashed border-[var(--accent)] py-3 text-center text-sm font-bold text-[var(--accent-text)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--accent-text)]">
          {busy ? "処理しています…" : "📷 写真を追加(カメラ / アルバム)"}
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            // 処理中は disabled にせず(フォーカスが外れて、どこにいるか分からなくなる)、選ぶ画面を開かないだけにする。
            aria-disabled={busy || undefined}
            onClick={(e) => {
              if (busy) e.preventDefault();
            }}
            onChange={(e) => void onPick(e.target.files)}
          />
        </label>
      )}
      {/* 処理中であることを読み上げる(フォーカスしたままでも分かるように)。 */}
      <span role="status" className="sr-only">
        {busy ? "写真を処理しています" : ""}
      </span>
      {error && <p role="alert" className="mt-2 text-xs text-[var(--danger)]">{error}</p>}
      <p className="mt-2 text-xs text-[var(--sub)]">
        1日{PHOTO_MAX_PER_RECORD}枚まで。保存時に自動で縮小します。圏外でも端末に保存され、通信できると同期します。
      </p>
    </div>
  );
}
