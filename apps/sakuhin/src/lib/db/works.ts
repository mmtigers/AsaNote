"use client";

import { fetchAllRows } from "@note/core/platform/db/fetchAllRows";
import { getSupabaseClient } from "@note/core/platform/supabase/client";
import { MAX_MEMO_LENGTH, MAX_TITLE_LENGTH, type FrameStyle, type WorkKind, normalizeFrame } from "@/constants/works";
import type { PreparedImages } from "@/lib/image/canvas";

// 作品の収蔵(docs/SPEC.md §5.2・§5.6・§7・§8)。
//   1. 写真(本体・サムネイル)を、収蔵した人のフォルダへ先に送る。
//   2. 作品の行を作る。
//   3. 行を作れなかったら、送った写真を消す(行があるのに写真が無い、を作らない)。
// 作品の id は端末で決める。再試行しても同じ行・同じ写真になり、二重に収蔵されない。

export const WORKS_BUCKET = "sakuhin-works";

export interface WorkInput {
  id: string;
  childId: string;
  madeOn: string;
  title: string;
  kind: WorkKind;
  memo: string;
  frame: FrameStyle;
  isFeatured: boolean;
}

export function imagePathFor(userId: string, workId: string): string {
  return `${userId}/${workId}.jpg`;
}

export function thumbPathFor(userId: string, workId: string): string {
  return `${userId}/${workId}_thumb.jpg`;
}

/** 入力の検査。問題があれば日本語のメッセージを返す。today は今日("YYYY-MM-DD")。 */
export function validateWork(input: WorkInput, today: string): string | null {
  if (!input.childId) return "作者(お子さま)を選んでください";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.madeOn)) return "制作日を入れてください";
  if (input.madeOn > today) return "制作日に未来の日付は入れられません";
  if (input.title.trim().length > MAX_TITLE_LENGTH) return `タイトルは${MAX_TITLE_LENGTH}文字以内で入力してください`;
  if (input.memo.trim().length > MAX_MEMO_LENGTH) return `メモは${MAX_MEMO_LENGTH}文字以内で入力してください`;
  return null;
}

// 再試行で、前回すでに送れていた写真(同じパス)は、送れたものとして扱う。
function isAlreadyExists(error: { message?: string; statusCode?: string | number } | null): boolean {
  if (!error) return false;
  return String(error.statusCode) === "409" || /already exists|Duplicate/i.test(error.message ?? "");
}

/**
 * 作品を収蔵する。成功して戻ったときだけ、サーバーに保存できている(§5.6 の「手放しても大丈夫」はこの後に出す)。
 * 失敗したら例外を投げる。入力と画像は呼び出し側に残るので、同じ id のまま再試行できる。
 */
export async function saveWork(input: WorkInput, images: PreparedImages, today: string): Promise<void> {
  const problem = validateWork(input, today);
  if (problem) throw new Error(problem);

  const supabase = getSupabaseClient();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) throw new Error("ログインが必要です");

  const imagePath = imagePathFor(userId, input.id);
  const thumbPath = thumbPathFor(userId, input.id);
  const bucket = supabase.storage.from(WORKS_BUCKET);

  for (const [path, blob] of [
    [imagePath, images.image],
    [thumbPath, images.thumb],
  ] as const) {
    const { error } = await bucket.upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (error && !isAlreadyExists(error)) throw error;
  }

  const { error } = await supabase.from("sakuhin_works").insert({
    id: input.id,
    child_id: input.childId,
    made_on: input.madeOn,
    title: input.title.trim(),
    kind: input.kind,
    memo: input.memo.trim(),
    frame: input.frame,
    is_featured: input.isFeatured,
    image_path: imagePath,
    thumb_path: thumbPath,
    width: images.width,
    height: images.height,
  });
  if (!error) return;
  // 前回の収蔵が成功していて、応答だけが届かなかった(同じ id の行がある)なら、収蔵できている。
  if (error.code === "23505") return;

  // 行を作れなかった: 送った写真を消す(自分のフォルダの、どの作品も使っていない写真は消せる)。失敗しても元のエラーを伝える。
  try {
    await bucket.remove([imagePath, thumbPath]);
  } catch (cleanupError) {
    console.error(cleanupError);
  }
  throw error;
}

// ---------------------------------------------------------------------
// 一覧(§5.1・§5.4・§5.7)
// ---------------------------------------------------------------------

/** 収蔵した作品(サーバーの行)。 */
export interface Work {
  id: string;
  childId: string;
  createdBy: string | null;
  madeOn: string;
  title: string;
  kind: WorkKind;
  memo: string;
  frame: FrameStyle;
  isFeatured: boolean;
  imagePath: string;
  thumbPath: string;
  width: number;
  height: number;
  createdAt: string;
  /** ゴミ箱に入れた日時。通常の作品は null。 */
  deletedAt: string | null;
}

interface WorkRow {
  id: string;
  child_id: string;
  created_by: string | null;
  made_on: string;
  title: string;
  kind: WorkKind;
  memo: string;
  frame: string;
  is_featured: boolean;
  image_path: string;
  thumb_path: string;
  width: number;
  height: number;
  created_at: string;
  deleted_at: string | null;
}

function toWork(row: WorkRow): Work {
  return {
    id: row.id,
    childId: row.child_id,
    createdBy: row.created_by,
    madeOn: row.made_on,
    title: row.title,
    kind: row.kind,
    memo: row.memo,
    frame: normalizeFrame(row.frame),
    isFeatured: row.is_featured,
    imagePath: row.image_path,
    thumbPath: row.thumb_path,
    width: row.width,
    height: row.height,
    createdAt: row.created_at,
    deletedAt: row.deleted_at,
  };
}

const WORK_COLUMNS =
  "id, child_id, created_by, made_on, title, kind, memo, frame, is_featured, image_path, thumb_path, width, height, created_at, deleted_at";

/** 見られる作品をすべて読む(ゴミ箱の作品は除く)。見られる範囲は RLS が決める: 見られる子どもの作品。制作日の新しい順。 */
export async function listWorks(): Promise<Work[]> {
  // 1回に返る行数の上限を超えても欠けないよう、ページに分けて全部読む(#490)。
  const supabase = getSupabaseClient();
  const rows = await fetchAllRows(() => supabase.from("sakuhin_works").select(WORK_COLUMNS).is("deleted_at", null), {
    order: [
      { column: "made_on", ascending: false },
      { column: "created_at", ascending: false },
    ],
  });
  return (rows as WorkRow[]).map(toWork);
}

/** ゴミ箱の作品。入れた日時の新しい順。 */
export async function listTrashedWorks(): Promise<Work[]> {
  const supabase = getSupabaseClient();
  const rows = await fetchAllRows(() => supabase.from("sakuhin_works").select(WORK_COLUMNS).not("deleted_at", "is", null), {
    order: [{ column: "deleted_at", ascending: false }],
  });
  return (rows as WorkRow[]).map(toWork);
}

/** 署名付き URL の有効期限。URL を知っていれば期限内は誰でも開けるため、短くする(おやノートと同じ考え方)。 */
export const SIGNED_URL_TTL_SECONDS = 60 * 60;

/** 写真の表示用の URL(非公開のバケットの署名付き URL)。読めなかった写真は含まない。 */
export async function getPhotoUrls(paths: string[]): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const { data, error } = await getSupabaseClient().storage.from(WORKS_BUCKET).createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
  if (error) throw error;
  const urls = new Map<string, string>();
  for (const item of data ?? []) {
    if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
  }
  return urls;
}

// ---------------------------------------------------------------------
// 作品の詳細での編集・削除(§5.5)。家族のメンバーなら、誰が収蔵した作品でも直せる・消せる(RLS)。
// ---------------------------------------------------------------------

export interface WorkPatch {
  childId?: string;
  madeOn?: string;
  title?: string;
  kind?: WorkKind;
  memo?: string;
  frame?: FrameStyle;
  isFeatured?: boolean;
}

/** 変える項目だけを送る(写真の入れ替えは replaceWorkPhoto)。 */
export async function updateWork(id: string, patch: WorkPatch): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.childId !== undefined) row.child_id = patch.childId;
  if (patch.madeOn !== undefined) row.made_on = patch.madeOn;
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.kind !== undefined) row.kind = patch.kind;
  if (patch.memo !== undefined) row.memo = patch.memo.trim();
  if (patch.frame !== undefined) row.frame = patch.frame;
  if (patch.isFeatured !== undefined) row.is_featured = patch.isFeatured;
  if (Object.keys(row).length === 0) return;
  const { data, error } = await getSupabaseClient().from("sakuhin_works").update(row).eq("id", id).select("id");
  if (error) throw error;
  // RLS で弾かれると、エラーにならず0件になる(家族を抜けた後など)。
  if (!data || data.length === 0) throw new Error("この作品は直せませんでした(見られなくなった可能性があります)");
}

/**
 * 収蔵した作品の写真を入れ替える(補正のやり直し。§5.5)。家族のメンバーなら、誰が収蔵した作品でも直せる。
 * 上書きはせず、新しい名前で送ってから行の置き場所を変える(途中で失敗しても、前の写真のまま残る)。
 * 前の写真は、置き場所が変わったときに DB のトリガーが「消す予定」に入れ、あとで消える。
 */
export async function replaceWorkPhoto(id: string, images: PreparedImages): Promise<void> {
  const supabase = getSupabaseClient();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) throw new Error("ログインが必要です");

  const name = `${userId}/${id}-${crypto.randomUUID().slice(0, 8)}`;
  const imagePath = `${name}.jpg`;
  const thumbPath = `${name}_thumb.jpg`;
  const bucket = supabase.storage.from(WORKS_BUCKET);
  const removeSent = async () => {
    try {
      await bucket.remove([imagePath, thumbPath]);
    } catch (cleanupError) {
      console.error(cleanupError);
    }
  };

  for (const [path, blob] of [
    [imagePath, images.image],
    [thumbPath, images.thumb],
  ] as const) {
    const { error } = await bucket.upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (error) {
      await removeSent();
      throw error;
    }
  }

  const { data, error } = await supabase
    .from("sakuhin_works")
    .update({ image_path: imagePath, thumb_path: thumbPath, width: images.width, height: images.height })
    .eq("id", id)
    .select("id");
  if (error) {
    // サーバーが断った(code がある)ときだけ、送った写真を消す。応答が届かなかっただけなら、行はもう新しい写真を
    // 指しているかもしれないので消さない。
    if (error.code) await removeSent();
    throw error;
  }
  // RLS で弾かれると、エラーにならず0件になる(家族を抜けた後など)。
  if (!data || data.length === 0) {
    await removeSent();
    throw new Error("この作品は直せませんでした(見られなくなった可能性があります)");
  }
}

async function setDeletedAt(id: string, value: string | null): Promise<void> {
  const { data, error } = await getSupabaseClient().from("sakuhin_works").update({ deleted_at: value }).eq("id", id).select("id");
  if (error) throw error;
  // RLS で弾かれると、エラーにならず0件になる(家族を抜けた後など)。
  if (!data || data.length === 0) throw new Error("この作品は変えられませんでした(見られなくなった可能性があります)");
}

/** 作品をゴミ箱に入れる。行も写真も残るので、ゴミ箱から元に戻せる。 */
export async function trashWork(id: string): Promise<void> {
  await setDeletedAt(id, new Date().toISOString());
}

/** ゴミ箱の作品を元に戻す。 */
export async function restoreWork(id: string): Promise<void> {
  await setDeletedAt(id, null);
}

/**
 * 作品を完全に削除する(ゴミ箱の画面から。元に戻せない)。写真を先に消してから行を消す(行を先に消すと、写真を使う作品が無くなり、
 * 収蔵した人以外は写真を消せなくなるため。Storage のポリシー)。補足写真の実体も、行(作品の削除で連鎖して消える)より先に消す。
 */
export async function deleteWork(work: Pick<Work, "id" | "imagePath" | "thumbPath">): Promise<void> {
  const supabase = getSupabaseClient();
  const extras = await listWorkPhotos(work.id);
  const { error: storageError } = await supabase.storage
    .from(WORKS_BUCKET)
    .remove([work.imagePath, work.thumbPath, ...extras.map((p) => p.imagePath)]);
  if (storageError) throw storageError;
  const { error } = await supabase.from("sakuhin_works").delete().eq("id", work.id);
  if (error) throw error;
}

// ---------------------------------------------------------------------
// 補足写真(最大3枚。補正なしで、撮ったまま。詳細の画面で見せる)
// ---------------------------------------------------------------------

/** 1つの作品に付けられる補足写真の数。DB(トリガー sakuhin_limit_work_photos)でも止める。 */
export const MAX_WORK_PHOTOS = 3;

export interface WorkPhoto {
  id: string;
  workId: string;
  imagePath: string;
  width: number;
  height: number;
  createdAt: string;
}

interface WorkPhotoRow {
  id: string;
  work_id: string;
  image_path: string;
  width: number;
  height: number;
  created_at: string;
}

export function extraPathFor(userId: string, photoId: string): string {
  return `${userId}/${photoId}_extra.jpg`;
}

function toWorkPhoto(row: WorkPhotoRow): WorkPhoto {
  return { id: row.id, workId: row.work_id, imagePath: row.image_path, width: row.width, height: row.height, createdAt: row.created_at };
}

/** 作品の補足写真(足した順)。 */
export async function listWorkPhotos(workId: string): Promise<WorkPhoto[]> {
  const { data, error } = await getSupabaseClient()
    .from("sakuhin_work_photos")
    .select("id, work_id, image_path, width, height, created_at")
    .eq("work_id", workId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as WorkPhotoRow[]).map(toWorkPhoto);
}

export const WORK_PHOTO_LIMIT_MESSAGE = `補足写真は1つの作品に${MAX_WORK_PHOTOS}枚までです`;

/** 上限を超えて選んだ補足写真を、足さなかったことの案内。 */
export function extraPhotosDroppedMessage(dropped: number): string {
  return `${WORK_PHOTO_LIMIT_MESSAGE}。選んだうちの${dropped}枚は足していません。`;
}

/**
 * 補足写真を足す。写真を先に送ってから行を作り、行を作れなかったら送った写真を消す(主写真と同じ手順)。
 * 3枚を超える場合は、送る前に断る(DB のトリガーでも止める)。
 */
export async function addWorkPhoto(workId: string, photo: { blob: Blob; width: number; height: number }): Promise<WorkPhoto> {
  const supabase = getSupabaseClient();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) throw new Error("ログインが必要です");
  if ((await listWorkPhotos(workId)).length >= MAX_WORK_PHOTOS) throw new Error(WORK_PHOTO_LIMIT_MESSAGE);

  const id = crypto.randomUUID();
  const path = extraPathFor(userId, id);
  const bucket = supabase.storage.from(WORKS_BUCKET);
  const { error: uploadError } = await bucket.upload(path, photo.blob, { contentType: "image/jpeg", upsert: false });
  if (uploadError && !isAlreadyExists(uploadError)) throw uploadError;

  const { data, error } = await supabase
    .from("sakuhin_work_photos")
    .insert({ id, work_id: workId, image_path: path, width: photo.width, height: photo.height })
    .select("id, work_id, image_path, width, height, created_at")
    .single();
  if (error) {
    try {
      await bucket.remove([path]);
    } catch (cleanupError) {
      console.error(cleanupError);
    }
    if (error.message?.includes("sakuhin_work_photo_limit")) throw new Error(WORK_PHOTO_LIMIT_MESSAGE);
    throw error;
  }
  return toWorkPhoto(data as WorkPhotoRow);
}

/** 補足写真を消す。写真の実体を先に消してから行を消す(主写真の削除と同じ理由)。 */
export async function deleteWorkPhoto(photo: Pick<WorkPhoto, "id" | "imagePath">): Promise<void> {
  const supabase = getSupabaseClient();
  const { error: storageError } = await supabase.storage.from(WORKS_BUCKET).remove([photo.imagePath]);
  if (storageError) throw storageError;
  const { error } = await supabase.from("sakuhin_work_photos").delete().eq("id", photo.id);
  if (error) throw error;
}
