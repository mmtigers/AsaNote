"use client";

import { useEffect, useRef, useState } from "react";
import { ChildAvatar } from "./ChildAvatar";
import { ChildPhotoCropper } from "./ChildPhotoCropper";

import type { ChildPhotoChoice } from "../types/childPhoto";

// 型の置き場は types/childPhoto(db・group が components に依存しないように。#365)。既存の import 元の互換のため再エクスポートする。
export type { ChildPhotoChoice };

// 顔写真(任意)の選択欄。写真を選ぶと範囲の指定(ChildPhotoCropper)が開き、決めた範囲を choice にする。
// 保存のときは、さらに正方形へ切り抜いて小さくして送る(db/childAvatars の makeAvatarBlob)。
export function ChildPhotoField({
  name,
  currentUrl,
  choice,
  onChange,
}: {
  name: string;
  /** いま登録されている顔写真の URL。 */
  currentUrl?: string | null;
  choice: ChildPhotoChoice;
  onChange: (choice: ChildPhotoChoice) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!(choice instanceof File)) return;
    const url = URL.createObjectURL(choice);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 選んだ File から作った一時 URL(外部の値)を表示用に持つ。後始末で解放する
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
      setPreviewUrl(null);
    };
  }, [choice]);

  const shown = choice === null ? null : choice instanceof File ? previewUrl : (currentUrl ?? null);
  const hasPhoto = choice instanceof File || (choice === undefined && !!currentUrl);

  return (
    <div className="flex items-center gap-3">
      <ChildAvatar name={name || "?"} url={shown} size={56} />
      <div className="flex flex-col items-start gap-1">
        <span className="text-[13px] font-bold">
          顔写真<span className="ml-1.5 text-xs font-normal text-[var(--sub)]">任意</span>
        </span>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          hidden
          aria-label="顔写真を選ぶ"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) setPicked(file);
          }}
        />
        <div className="flex gap-3 text-xs">
          <button type="button" onClick={() => inputRef.current?.click()} className="text-[var(--accent-text)] underline underline-offset-2">
            {hasPhoto ? "写真を変える" : "写真を選ぶ"}
          </button>
          {hasPhoto && (
            <button type="button" onClick={() => onChange(choice instanceof File && currentUrl ? undefined : null)} className="text-[var(--sub)] underline underline-offset-2">
              {choice instanceof File && currentUrl ? "もとに戻す" : "写真を外す"}
            </button>
          )}
        </div>
      </div>
      {picked && (
        <ChildPhotoCropper
          file={picked}
          onCancel={() => setPicked(null)}
          onDone={(cropped) => {
            setPicked(null);
            onChange(cropped);
          }}
        />
      )}
    </div>
  );
}
