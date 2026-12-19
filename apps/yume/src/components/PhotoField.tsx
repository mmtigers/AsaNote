"use client";

import { useRef } from "react";
import { TAP_AREA_44 } from "@note/core/platform/tapTarget";

export interface PhotoThumb {
  /** 画面の中だけで使う、写真の見分け(保存済みは写真の id、選んだばかりは端末で決めた id)。 */
  key: string;
  /** 表示用の URL(保存済みは署名付き URL、選んだばかりは端末の中の URL)。読めなかったときは undefined。 */
  url: string | undefined;
}

/**
 * 足す・直す画面の写真の欄(docs/SPEC.md §8)。小さな写真を並べ、× で外し、＋ で足す。
 * 上限に達したら ＋ を隠す。カメラでも、写真の一覧からでも選べる(accept="image/*")。
 */
export function PhotoField({
  photos,
  max,
  preparing,
  disabled,
  onAdd,
  onRemove,
}: {
  photos: readonly PhotoThumb[];
  max: number;
  /** 選んだ写真を小さくしている途中。 */
  preparing: boolean;
  disabled: boolean;
  onAdd: (files: File[]) => void;
  onRemove: (key: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-wrap gap-2">
      {photos.map((photo, index) => (
        <div key={photo.key} className="relative size-16">
          {photo.url ? (
            // 署名付き URL・端末の中の URL なので、next/image の最適化は使わない。
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo.url} alt={`写真${index + 1}`} className="size-16 rounded-xl bg-[var(--surface-2)] object-cover" />
          ) : (
            <span className="grid size-16 place-items-center rounded-xl bg-[var(--surface-2)] text-xs text-[var(--sub)]">写真</span>
          )}
          <button
            type="button"
            aria-label={`写真${index + 1}を外す`}
            disabled={disabled}
            onClick={() => onRemove(photo.key)}
            className={`absolute -top-1.5 -right-1.5 grid size-6 place-items-center rounded-full bg-[var(--ink)] text-xs text-[var(--bg)] shadow disabled:opacity-60 ${TAP_AREA_44}`}
          >
            ×
          </button>
        </div>
      ))}
      {preparing && (
        <span className="grid size-16 place-items-center rounded-xl bg-[var(--surface-2)] text-[12px] text-[var(--sub)]">整えています…</span>
      )}
      {photos.length < max && !preparing && (
        <>
          <button
            type="button"
            aria-label="写真を足す"
            disabled={disabled}
            onClick={() => input.current?.click()}
            className="grid size-16 place-items-center rounded-xl border-2 border-dashed border-[var(--line)] bg-[var(--surface)] text-2xl text-[var(--sub)] disabled:opacity-60"
          >
            ＋
          </button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            multiple
            hidden
            data-testid="photo-input"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length > 0) onAdd(files);
            }}
          />
        </>
      )}
    </div>
  );
}
