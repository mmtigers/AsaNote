"use client";

import { useEffect, useMemo, useState } from "react";
import { reportHandledError } from "../../platform/clientErrors";
import { getSupabaseClient } from "../../platform/supabase/client";

// 子どもの顔写真(4つのアプリ共通。Storage の非公開バケット child-avatars)。
// 端末で正方形に切り抜いて小さくしてから送る(元の大きな写真は送らない)。

export const CHILD_AVATARS_BUCKET = "child-avatars";
export const AVATAR_SIZE = 256;
const AVATAR_JPEG_QUALITY = 0.85;
/** これより大きいファイルは、読み込む前に断る(端末のメモリを使い切らないように)。 */
const MAX_INPUT_BYTES = 40 * 1024 * 1024;
/** 署名付き URL の有効期限(短くする。作品の写真と同じ考え方)。 */
const SIGNED_URL_TTL_SECONDS = 60 * 60;

/** 縦横の短い辺に合わせた、中央の正方形(切り抜く範囲)。 */
export function squareCropRect(width: number, height: number): { x: number; y: number; size: number } {
  const size = Math.min(width, height);
  return { x: Math.floor((width - size) / 2), y: Math.floor((height - size) / 2), size };
}

export const MAX_AVATAR_ZOOM = 5;

export interface AvatarCropView {
  /** 拡大率(1 = 短い辺いっぱい。MAX_AVATAR_ZOOM まで)。 */
  zoom: number;
  /** 切り抜く範囲の中心(元の写真の幅・高さに対する 0〜1 の位置)。 */
  cx: number;
  cy: number;
}

export const DEFAULT_AVATAR_CROP_VIEW: AvatarCropView = { zoom: 1, cx: 0.5, cy: 0.5 };

/** 拡大率と中心から、切り抜く正方形(元の写真のピクセル)を決める。範囲は、必ず写真の内側に収める。 */
export function cropRectFromView(width: number, height: number, view: AvatarCropView): { x: number; y: number; size: number } {
  const zoom = Math.min(Math.max(view.zoom, 1), MAX_AVATAR_ZOOM);
  const size = Math.max(1, Math.round(Math.min(width, height) / zoom));
  const x = Math.min(Math.max(Math.round(view.cx * width - size / 2), 0), width - size);
  const y = Math.min(Math.max(Math.round(view.cy * height - size / 2), 0), height - size);
  return { x, y, size };
}

/** 写真を読み込む(向き(EXIF)は反映する)。大きすぎる・壊れている写真は、利用者向けの文言のエラーにする。 */
export async function loadAvatarBitmap(file: Blob): Promise<ImageBitmap> {
  if (file.size > MAX_INPUT_BYTES) throw new Error("写真が大きすぎて読み込めません(40MB まで)。別の写真を選んでください");
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("この写真は読み込めませんでした。別の写真を選んでください");
  }
}

/** 写真の指定の正方形を、maxOut 以内の JPEG にする(撮影情報は付かない)。 */
export async function cropBitmapToJpeg(
  bitmap: ImageBitmap,
  crop: { x: number; y: number; size: number },
  maxOut: number,
  quality: number,
): Promise<Blob> {
  const out = Math.min(maxOut, crop.size);
  const canvas = document.createElement("canvas");
  canvas.width = out;
  canvas.height = out;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("この写真は読み込めませんでした。別の写真を選んでください");
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, out, out);
  ctx.drawImage(bitmap, crop.x, crop.y, crop.size, crop.size, 0, 0, out, out);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new Error("この写真は読み込めませんでした。別の写真を選んでください");
  return blob;
}

/** 写真を、中央の正方形に切り抜いて AVATAR_SIZE 以内の JPEG にする(向き(EXIF)は反映し、撮影情報は付かない)。 */
export async function makeAvatarBlob(file: Blob): Promise<Blob> {
  const bitmap = await loadAvatarBitmap(file);
  try {
    return await cropBitmapToJpeg(bitmap, squareCropRect(bitmap.width, bitmap.height), AVATAR_SIZE, AVATAR_JPEG_QUALITY);
  } finally {
    bitmap.close();
  }
}

export function avatarPathFor(userId: string, childId: string, token: string): string {
  return `${userId}/${childId}-${token}.jpg`;
}

/** 顔写真を送り、置き場所(avatar_path に保存する値)を返す。差し替えのたびに別のパスにする(表示の古い控えを避ける)。 */
export async function uploadChildAvatar(childId: string, blob: Blob): Promise<string> {
  const supabase = getSupabaseClient();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) throw new Error("ログインが必要です");
  const path = avatarPathFor(userId, childId, crypto.randomUUID().slice(0, 8));
  const { error } = await supabase.storage.from(CHILD_AVATARS_BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  return path;
}

/** 顔写真の実体を消す。消せなくても処理は止めない(行の更新・削除のあとの後始末のため)。 */
export async function removeChildAvatarFile(path: string): Promise<void> {
  try {
    await getSupabaseClient().storage.from(CHILD_AVATARS_BUCKET).remove([path]);
  } catch (error) {
    reportHandledError("storage/child-avatar-remove", error);
  }
}

/** 表示用の URL(非公開バケットの署名付き URL)。読めなかった写真は含まない。 */
export async function getChildAvatarUrls(paths: string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (paths.length === 0) return urls;
  const { data, error } = await getSupabaseClient().storage.from(CHILD_AVATARS_BUCKET).createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
  if (error) throw error;
  for (const item of data ?? []) {
    if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
  }
  return urls;
}

/** 子どもの顔写真の URL(avatar_path → URL)。写真が無い・読めないときは、その子の分が無いだけ(画面はイニシャルを出す)。 */
export function useChildAvatarUrls(children: ReadonlyArray<{ avatar_path?: string | null }> | null): Map<string, string> {
  const key = useMemo(
    () => [...new Set((children ?? []).map((c) => c.avatar_path).filter((p): p is string => !!p))].sort().join("\n"),
    [children],
  );
  const [urls, setUrls] = useState<{ key: string; map: Map<string, string> }>({ key: "", map: new Map() });
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    getChildAvatarUrls(key.split("\n")).then(
      (map) => {
        if (!cancelled) setUrls({ key, map });
      },
      (error: unknown) => reportHandledError("storage/child-avatar-urls", error),
    );
    return () => {
      cancelled = true;
    };
  }, [key]);
  return urls.key === key ? urls.map : new Map();
}
