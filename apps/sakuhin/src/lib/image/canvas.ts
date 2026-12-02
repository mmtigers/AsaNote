"use client";

// 写真の読み込み・回転・四隅合わせの補正・JPEG への書き出し(docs/SPEC.md §5.2・§8)。canvas を使う部分。
// 計算(射影変換・大きさ)は perspective.ts にあり、単体テストはそちらで行う。
//   - 向き(EXIF の回転)は、読み込むときに反映する(createImageBitmap の imageOrientation)。
//   - JPEG にし直すため、位置情報などの撮影情報(EXIF)は付かない(おやノートの imageResize と同じ方針)。

import { fitWithin, outputSize, warpPixels, type Quad } from "./perspective";

/** 収蔵する本体の画像の長い辺(§8)。 */
export const IMAGE_MAX_EDGE = 1600;
/** 一覧に使うサムネイルの長い辺(§8)。 */
export const THUMB_MAX_EDGE = 400;
export const JPEG_QUALITY = 0.85;
/** 四隅合わせの間に扱う画像の長い辺。補正で縮むので、本体より少し大きく持つ(端末のメモリを使いすぎない程度)。 */
export const EDIT_MAX_EDGE = 2400;
/** これより大きいファイルは、読み込む前に断る(端末のメモリを使い切らないように)。 */
export const MAX_INPUT_BYTES = 40 * 1024 * 1024;

export class ImageError extends Error {
  constructor(readonly reason: "too-large" | "unreadable") {
    super(reason);
    this.name = "ImageError";
  }
}

function newCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ImageError("unreadable");
  return ctx;
}

/** 写真のファイルを、四隅合わせ用の canvas にする(長い辺 EDIT_MAX_EDGE 以内)。 */
export async function loadImageFile(file: Blob): Promise<HTMLCanvasElement> {
  if (file.size > MAX_INPUT_BYTES) throw new ImageError("too-large");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ImageError("unreadable");
  }
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, EDIT_MAX_EDGE);
    const canvas = newCanvas(width, height);
    const ctx = context2d(canvas);
    // 透過のある画像(PNG)は、JPEG で黒くならないよう白を敷く。
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

/** 時計回りに90度回す。 */
export function rotateClockwise(src: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = newCanvas(src.height, src.width);
  const ctx = context2d(canvas);
  ctx.translate(canvas.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(src, 0, 0);
  return canvas;
}

/** 四隅合わせの補正。quad が null なら補正しない(立体の作品など。§5.2)。結果は長い辺 IMAGE_MAX_EDGE 以内。 */
export function correctImage(src: HTMLCanvasElement, quad: Quad | null): HTMLCanvasElement {
  if (!quad) return resizeCanvas(src, IMAGE_MAX_EDGE);
  const { width, height } = outputSize(quad, IMAGE_MAX_EDGE);
  const pixels = context2d(src).getImageData(0, 0, src.width, src.height);
  const out = warpPixels({ data: pixels.data, width: src.width, height: src.height }, quad, width, height);
  const canvas = newCanvas(width, height);
  context2d(canvas).putImageData(new ImageData(out, width, height), 0, 0);
  return canvas;
}

/** 縦横比を保って、長い辺を maxEdge 以内に縮める(小さい画像は拡大しない)。 */
export function resizeCanvas(src: HTMLCanvasElement, maxEdge: number): HTMLCanvasElement {
  const { width, height } = fitWithin(src.width, src.height, maxEdge);
  const canvas = newCanvas(width, height);
  const ctx = context2d(canvas);
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(src, 0, 0, width, height);
  return canvas;
}

export async function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  if (!blob) throw new ImageError("unreadable");
  return blob;
}

export interface PreparedImages {
  image: Blob;
  thumb: Blob;
  width: number;
  height: number;
}

/** 補正後の画像から、送る本体とサムネイルを作る(§8)。 */
export async function prepareImages(corrected: HTMLCanvasElement): Promise<PreparedImages> {
  const main = resizeCanvas(corrected, IMAGE_MAX_EDGE);
  const thumb = resizeCanvas(corrected, THUMB_MAX_EDGE);
  return { image: await toJpeg(main), thumb: await toJpeg(thumb), width: main.width, height: main.height };
}

export interface PreparedPhoto {
  blob: Blob;
  width: number;
  height: number;
}

/** 補足写真を送れる形にする。補正はせず、向きを直して長い辺 IMAGE_MAX_EDGE 以内の JPEG にするだけ(撮ったまま)。 */
export async function prepareExtraPhoto(file: Blob): Promise<PreparedPhoto> {
  const resized = resizeCanvas(await loadImageFile(file), IMAGE_MAX_EDGE);
  return { blob: await toJpeg(resized), width: resized.width, height: resized.height };
}
