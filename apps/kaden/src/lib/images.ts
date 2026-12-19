"use client";

// 写真・スクショを端末で縮小してから送る(docs/SPEC.md v0.3)。スクショは文字が読めるよう長辺1600px、料理の写真は長辺1280px。
// JPEG(品質0.82)にそろえる。向き(EXIF)は、ブラウザに合わせて直してから描く。

export const SHOT_MAX_SIDE = 1600;
export const PHOTO_MAX_SIDE = 1280;
const QUALITY = 0.82;

export interface ResizedImage {
  blob: Blob;
  width: number;
  height: number;
}

/** 長辺を maxSide 以下にした大きさ(小さいものは大きくしない)。 */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export async function resizeImage(file: Blob, maxSide: number): Promise<ResizedImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const size = fitWithin(bitmap.width, bitmap.height, maxSide);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("画像を処理できませんでした");
    // 透明な部分(PNG のスクショなど)が黒くならないよう、白で塗ってから描く。
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(bitmap, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!blob) throw new Error("画像を処理できませんでした");
    return { blob, ...size };
  } finally {
    bitmap.close();
  }
}

/** 貼り付け・選んだファイルのうち、画像だけ。 */
export function imageFiles(files: Iterable<File> | ArrayLike<File> | null | undefined): File[] {
  if (!files) return [];
  return Array.from(files).filter((f) => f.type.startsWith("image/"));
}
