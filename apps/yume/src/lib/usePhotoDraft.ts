"use client";

import { useEffect, useRef, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import type { PhotoThumb } from "@/components/PhotoField";
import { MAX_PHOTOS, type DreamPhoto } from "@/lib/db/media";
import { ImageResizeError, resizeToJpeg, type ResizedImage } from "@/lib/image/resize";

interface NewPhoto {
  key: string;
  image: ResizedImage;
  /** 端末の中の表示用 URL(URL.createObjectURL)。 */
  preview: string;
}

/**
 * 入力画面の写真の欄の中身(足す・直す画面と、叶った画面で使う。docs/SPEC.md §8)。
 * 保存済みの写真(外すと「消す」になる)と、選んだばかりの写真(小さくしてから持つ)を、保存するまで端末の中だけで扱う。
 * max は、この欄に置ける枚数(ゆめの写真と感想の写真の合計が5枚になるよう、呼ぶ側が決める)。
 * limitMessage は、選んだ写真が多すぎたときの文。
 */
export function usePhotoDraft(
  initial: readonly DreamPhoto[],
  urls: ReadonlyMap<string, string>,
  max: number,
  limitMessage = `写真は${MAX_PHOTOS}枚までです。`,
) {
  const [kept, setKept] = useState<DreamPhoto[]>(() => [...initial]);
  const [added, setAdded] = useState<NewPhoto[]>([]);
  const [preparing, setPreparing] = useState(false);
  const previews = useRef<string[]>([]);

  useEffect(
    () => () => {
      for (const url of previews.current) URL.revokeObjectURL(url);
    },
    [],
  );

  const count = kept.length + added.length;
  const thumbs: PhotoThumb[] = [...kept.map((p) => ({ key: p.id, url: urls.get(p.path) })), ...added.map((p) => ({ key: p.key, url: p.preview }))];

  /** 選んだ写真を小さくして足す。足せなかった写真があれば、その理由の文を返す。 */
  async function add(files: File[]): Promise<string | null> {
    const room = max - count;
    const accepted = files.slice(0, Math.max(0, room));
    const problems: string[] = [];
    if (files.length > accepted.length) problems.push(limitMessage);
    setPreparing(true);
    const next: NewPhoto[] = [];
    for (const file of accepted) {
      try {
        const image = await resizeToJpeg(file);
        const preview = URL.createObjectURL(image.blob);
        previews.current.push(preview);
        next.push({ key: crypto.randomUUID(), image, preview });
      } catch (e) {
        if (!(e instanceof ImageResizeError)) {
          console.error(e);
          reportHandledError("form/yume-photo-resize", e);
        }
        const message =
          e instanceof ImageResizeError && e.reason === "too-large" ? "大きすぎる写真がありました。" : "読み込めない写真がありました。";
        if (!problems.includes(message)) problems.push(message);
      }
    }
    setAdded((prev) => [...prev, ...next]);
    setPreparing(false);
    return problems.length > 0 ? problems.join("") : null;
  }

  function remove(key: string) {
    setKept((prev) => prev.filter((p) => p.id !== key));
    setAdded((prev) => {
      const target = prev.find((p) => p.key === key);
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter((p) => p.key !== key);
    });
  }

  /** 開いたときの状態に戻す。 */
  function reset() {
    setKept([...initial]);
    setAdded((prev) => {
      for (const p of prev) URL.revokeObjectURL(p.preview);
      return [];
    });
  }

  return {
    thumbs,
    count,
    preparing,
    add,
    remove,
    reset,
    /** 保存済みのうち、外した写真(保存で消す)。 */
    removed: initial.filter((p) => !kept.some((k) => k.id === p.id)),
    /** 選んだばかりの写真(保存で足す)。 */
    addedImages: added.map((p) => p.image),
  };
}
