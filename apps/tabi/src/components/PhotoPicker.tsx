"use client";

import { useEffect, useRef, useState } from "react";

/** 選んだ写真と、その小さな画像(サムネイル)の URL。URL は選んだときに作り、外すとき・画面を離れるときに捨てる。 */
export interface PickedPhoto {
  file: File;
  url: string;
}

/** 写真を足す。上限を超えた分は足さず、その枚数を返す(#619)。 */
export function addPhotos(prev: PickedPhoto[], files: File[], max: number, makeUrl: (f: File) => string): { next: PickedPhoto[]; dropped: number } {
  const room = Math.max(0, max - prev.length);
  const taken = files.slice(0, room);
  return { next: [...prev, ...taken.map((file) => ({ file, url: makeUrl(file) }))], dropped: files.length - taken.length };
}

const smallLabel = "rounded-[6px] bg-[var(--surface-2)] px-1.5 py-0.5 text-[12px]";

/**
 * 記録の写真(docs/SPEC.md §5.3 の6)。選んだ写真を小さな画像で並べ、1枚ずつ外せる。上限は max 枚。
 * 上限を超えて選んだ分は足さず、その枚数を知らせる。上限に達したら「写真を足す」を押せない見た目にする(#619)。
 */
export function PhotoPicker({ photos, onChange, max }: { photos: PickedPhoto[]; onChange: (next: PickedPhoto[]) => void; max: number }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [dropped, setDropped] = useState(0);
  const full = photos.length >= max;

  // 画面を離れるときに、残っている小さな画像の URL を捨てる。
  const latest = useRef(photos);
  useEffect(() => {
    latest.current = photos;
  }, [photos]);
  useEffect(() => () => latest.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  return (
    <div className="flex flex-col gap-2">
      <span className="flex items-center gap-2 text-[13px] text-[var(--sub)]">
        写真 <small className={smallLabel}>任意・{max}枚まで</small>
        <span aria-label={`${photos.length}枚を選んでいます`}>{photos.length} / {max}</span>
      </span>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (picked.length === 0) return;
          const r = addPhotos(photos, picked, max, (f) => URL.createObjectURL(f));
          setDropped(r.dropped);
          onChange(r.next);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        {photos.map((p, i) => (
          <div key={p.url} className="relative h-16 w-16 flex-none">
            {/* eslint-disable-next-line @next/next/no-img-element -- 端末の中の写真(blob: の URL)。最適化の対象にしない */}
            <img src={p.url} alt={`${i + 1}枚目の写真`} className="h-16 w-16 rounded-xl object-cover" />
            <button
              type="button"
              aria-label={`${i + 1}枚目の写真を外す`}
              className="absolute -right-3 -top-3 flex h-11 w-11 items-center justify-center"
              onClick={() => {
                URL.revokeObjectURL(p.url);
                setDropped(0);
                onChange(photos.filter((_, j) => j !== i));
              }}
            >
              <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--surface)] text-[12px] font-bold text-[var(--ink)]">✕</span>
            </button>
          </div>
        ))}
        <button
          type="button"
          className="min-h-11 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => fileRef.current?.click()}
          disabled={full}
        >
          📷 写真を足す
        </button>
      </div>
      <p role="status" className="text-[12px] text-[var(--sub)] empty:hidden">
        {dropped > 0 ? `写真は${max}枚までです。${dropped}枚は足しませんでした。` : full ? `写真は${max}枚までです。` : ""}
      </p>
    </div>
  );
}
