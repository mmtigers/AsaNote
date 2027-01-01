"use client";

import { reportHandledError } from "@note/core/platform/clientErrors";
import { fetchAllRows } from "@note/core/platform/db/fetchAllRows";
import { getSupabaseClient } from "@note/core/platform/supabase/client";
import type { Database, Json } from "@/lib/db/database.types";
import { BUILTINS, type Builtin } from "@/lib/builtins";
import { PHOTO_MAX_SIDE, SHOT_MAX_SIDE, resizeImage } from "@/lib/images";
import {
  MAX_SHOTS,
  validateRecipeInput,
  validateRecordEdits,
  versionToRemoveOnUndo,
  type Category,
  type Edit,
  type Log,
  type Rating,
  type Reaction,
  type Recipe,
  type RecipeInput,
  type RecordPlan,
  type Shot,
  type Version,
} from "@/lib/recipes";

// レシピ・版・記録・スクショの読み書き(docs/SPEC.md §4)。見られる・直せる範囲はサーバー(RLS)が決める。
// 写真の実体はバケット gohan-photos の `<送った人の id>/<レシピの id>/<スクショまたは記録の id>.jpg`。
// 送るときは実体→行の順、消すときは行→実体の順(行があるのに実体が無い、を作らない。#732)。

export const PHOTO_BUCKET = "gohan-photos";

type RecipeRow = Database["public"]["Tables"]["gohan_recipes"]["Row"];
type VersionRow = Database["public"]["Tables"]["gohan_versions"]["Row"];
type ShotRow = Database["public"]["Tables"]["gohan_shots"]["Row"];
type LogRow = Database["public"]["Tables"]["gohan_logs"]["Row"];

const RECIPE_COLUMNS =
  "id, builtin_key, no, name, category, body, url, source, best_version, next_note, hidden, gohan_versions(n, base, change, edits), gohan_shots(id, image_path, width, height, created_at)";

type ListedRecipe = Pick<RecipeRow, "id" | "builtin_key" | "no" | "name" | "category" | "body" | "url" | "source" | "best_version" | "next_note" | "hidden"> & {
  gohan_versions: Pick<VersionRow, "n" | "base" | "change" | "edits">[] | null;
  gohan_shots: Pick<ShotRow, "id" | "image_path" | "width" | "height" | "created_at">[] | null;
};

function asEdits(value: Json): Edit[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((e) => {
    if (!e || typeof e !== "object" || Array.isArray(e) || typeof e.to !== "string") return [];
    const edit: Edit = { to: e.to };
    if (typeof e.item === "string" && e.item) edit.item = e.item;
    if (typeof e.from === "string" && e.from) edit.from = e.from;
    return [edit];
  });
}

function asMarks<T extends string>(value: Json, allowed: readonly T[]): Record<string, T> {
  const out: Record<string, T> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [k, v] of Object.entries(value)) if (typeof v === "string" && (allowed as readonly string[]).includes(v)) out[k] = v as T;
  return out;
}

export function toRecipe(row: ListedRecipe): Recipe {
  return {
    id: row.id,
    builtinKey: row.builtin_key,
    no: row.no,
    name: row.name,
    category: row.category as Category,
    body: row.body,
    url: row.url,
    source: row.source,
    best: row.best_version,
    next: row.next_note,
    hidden: row.hidden,
    versions: (row.gohan_versions ?? []).map((v) => ({ n: v.n, base: v.base, change: v.change, edits: asEdits(v.edits) })).sort((a, b) => a.n - b.n),
    shots: (row.gohan_shots ?? [])
      .slice()
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((s) => ({ id: s.id, path: s.image_path, width: s.width, height: s.height })),
    virtual: false,
  };
}

export function toLog(row: Pick<LogRow, "id" | "recipe_id" | "version" | "made_on" | "ratings" | "reactions" | "photo_path" | "created_at">): Log {
  return {
    id: row.id,
    recipeId: row.recipe_id,
    version: row.version,
    madeOn: row.made_on,
    ratings: asMarks<Rating>(row.ratings, ["again", "ok", "meh"]),
    reactions: asMarks<Reaction>(row.reactions, ["all", "some", "none"]),
    photoPath: row.photo_path,
    createdAt: row.created_at,
  };
}

export async function listRecipes(): Promise<Recipe[]> {
  const { data, error } = await getSupabaseClient().from("gohan_recipes").select(RECIPE_COLUMNS).order("no");
  if (error) throw error;
  return ((data ?? []) as unknown as ListedRecipe[]).map(toRecipe);
}

/** 見られる記録をすべて読む(1回に返る行数の上限を超えても欠けないよう、ページに分ける。#490)。作った日の古い順。 */
export async function listLogs(): Promise<Log[]> {
  const supabase = getSupabaseClient();
  const rows = await fetchAllRows(() => supabase.from("gohan_logs").select("id, recipe_id, version, made_on, ratings, reactions, photo_path, created_at"), {
    order: [{ column: "made_on" }, { column: "created_at" }],
  });
  return rows.map(toLog);
}

async function requireUserId(): Promise<string> {
  const { data } = await getSupabaseClient().auth.getUser();
  const id = data.user?.id;
  if (!id) throw new Error("ログインが必要です");
  return id;
}

/** 重なり(同じ id の行がすでにある)の誤り。再試行で前の試行が保存できていたときに起きる。 */
const isDuplicate = (error: { code?: string } | null) => error?.code === "23505";

/** 版1を作る(すでにあれば何もしない)。 */
async function ensureFirstVersion(recipeId: string): Promise<void> {
  const { error } = await getSupabaseClient().from("gohan_versions").insert({ recipe_id: recipeId, n: 1, change: "はじめの作り方" });
  if (error && !isDuplicate(error)) throw error;
}

/**
 * はじめの料理の行を作る(SPEC §4.1)。自分がすでに作っていれば、その行を使う。行の id を返す。
 */
export async function materializeBuiltin(builtin: Builtin): Promise<string> {
  const supabase = getSupabaseClient();
  const id = crypto.randomUUID();
  const { error } = await supabase.from("gohan_recipes").insert({ id, builtin_key: builtin.key, no: builtin.no, name: builtin.name, category: builtin.category });
  if (error && !isDuplicate(error)) throw error;
  let recipeId = id;
  if (error) {
    const me = await requireUserId();
    const { data, error: findError } = await supabase.from("gohan_recipes").select("id").eq("created_by", me).eq("builtin_key", builtin.key).maybeSingle();
    if (findError) throw findError;
    if (!data) throw error;
    recipeId = data.id;
  }
  await ensureFirstVersion(recipeId);
  return recipeId;
}

/** 書き込む前に、行のある id にする(virtual なら行を作る)。 */
export async function ensureRecipeRow(recipe: Recipe): Promise<string> {
  if (!recipe.virtual) return recipe.id;
  const builtin = BUILTINS.find((b) => b.key === recipe.builtinKey);
  if (!builtin) throw new Error("このレシピは見つかりませんでした");
  return materializeBuiltin(builtin);
}

function recipeValues(input: RecipeInput) {
  return {
    name: input.name.trim(),
    category: input.category,
    body: input.body,
    url: input.url.trim() || null,
    source: input.source.trim(),
  };
}

/** レシピを足す。id は端末で決める(再試行しても二重にならない)。 */
export async function createRecipe(id: string, no: number, input: RecipeInput): Promise<void> {
  const problem = validateRecipeInput(input);
  if (problem) throw new Error(problem);
  const { error } = await getSupabaseClient().from("gohan_recipes").insert({ id, no, ...recipeValues(input) });
  if (error && !isDuplicate(error)) throw error;
  if (error) {
    const { error: updateError } = await getSupabaseClient().from("gohan_recipes").update(recipeValues(input)).eq("id", id);
    if (updateError) throw updateError;
  }
  await ensureFirstVersion(id);
}

async function updateRecipeRow(id: string, values: Database["public"]["Tables"]["gohan_recipes"]["Update"]): Promise<void> {
  const { data, error } = await getSupabaseClient().from("gohan_recipes").update(values).eq("id", id).select("id");
  if (error) throw error;
  if ((data ?? []).length === 0) throw new Error("このレシピは見つかりませんでした。消されたか、見られなくなった可能性があります。");
}

export async function updateRecipe(id: string, input: RecipeInput): Promise<void> {
  const problem = validateRecipeInput(input);
  if (problem) throw new Error(problem);
  await updateRecipeRow(id, recipeValues(input));
}

export async function setHidden(id: string, hidden: boolean): Promise<void> {
  await updateRecipeRow(id, { hidden });
}

export async function setBestVersion(id: string, n: number): Promise<void> {
  await updateRecipeRow(id, { best_version: n });
}

async function removeFiles(paths: string[]): Promise<void> {
  const list = paths.filter(Boolean);
  if (list.length === 0) return;
  const { error } = await getSupabaseClient().storage.from(PHOTO_BUCKET).remove(list);
  if (error) throw error;
}

/**
 * 行を消せたあとに、写真の実体を消す。その場で消せるのは自分が送った写真だけ(Storage の権限)。家族の写真と、消すのに失敗した
 * 写真は、行が消えたときに DB のトリガーが「消す予定」に入れ、サーバーが後で消す(#492)。行はもう無いので、失敗にはしない。
 */
async function removeFilesAfterRows(paths: string[]): Promise<void> {
  await removeFiles(paths).catch((e) => reportHandledError("gohan/photo-remove", e));
}

/** レシピを消す。行(版・記録・スクショは連鎖で消える)を先に消し、消せたときだけスクショ・記録の写真の実体を消す(#732)。 */
export async function deleteRecipe(recipe: Recipe, logs: readonly Log[]): Promise<void> {
  if (recipe.virtual) return;
  const { data, error } = await getSupabaseClient().from("gohan_recipes").delete().eq("id", recipe.id).select("id");
  if (error) throw error;
  if ((data ?? []).length === 0) return;
  await removeFilesAfterRows([...recipe.shots.map((s) => s.path), ...logs.filter((l) => l.recipeId === recipe.id && l.photoPath).map((l) => l.photoPath as string)]);
}

/** スクショを足す(1品10枚まで)。送れた枚数を返す。 */
export async function addShots(recipeId: string, currentCount: number, files: readonly File[]): Promise<number> {
  const room = MAX_SHOTS - currentCount;
  const list = files.slice(0, Math.max(0, room));
  if (list.length === 0) return 0;
  const me = await requireUserId();
  const supabase = getSupabaseClient();
  for (const file of list) {
    const image = await resizeImage(file, SHOT_MAX_SIDE);
    const id = crypto.randomUUID();
    const path = `${me}/${recipeId}/${id}.jpg`;
    const { error: uploadError } = await supabase.storage.from(PHOTO_BUCKET).upload(path, image.blob, { contentType: "image/jpeg" });
    if (uploadError) throw uploadError;
    const { error } = await supabase.from("gohan_shots").insert({ id, recipe_id: recipeId, image_path: path, width: image.width, height: image.height });
    if (error) {
      await removeFiles([path]).catch(() => undefined);
      if (error.message.includes("gohan_shot_limit")) throw new Error(`スクショは1品${MAX_SHOTS}枚までです`);
      throw error;
    }
  }
  return list.length;
}

/** スクショを消す。行→実体の順(#732)。 */
export async function removeShot(shot: Shot): Promise<void> {
  const { data, error } = await getSupabaseClient().from("gohan_shots").delete().eq("id", shot.id).select("id");
  if (error) throw error;
  if ((data ?? []).length > 0) await removeFilesAfterRows([shot.path]);
}

export interface RecordValues {
  id: string;
  madeOn: string;
  ratings: Record<string, Rating>;
  reactions: Record<string, Reaction>;
  edits: readonly { item: string; to: string }[];
  next: string;
  photo: File | null;
}

/** 変えた点の並びを、比べられる形にする(DB の jsonb はキーの順を保たない)。 */
function editsKey(edits: readonly Edit[]): string {
  return JSON.stringify(edits.map((e) => [e.item ?? "", e.from ?? "", e.to]));
}

/**
 * 版の番号が重なったとき、その版が「この記録の前の試行で自分が作った版」か。
 * 通信が切れて、版だけ入って記録が入らなかったあとのやり直しなら true(続けて記録してよい)。
 * 家族が同時に作った版なら false。
 */
async function isOwnEarlierVersion(recipeId: string, v: Version): Promise<boolean> {
  const me = await requireUserId();
  const { data, error } = await getSupabaseClient()
    .from("gohan_versions")
    .select("base, change, edits, created_by")
    .eq("recipe_id", recipeId)
    .eq("n", v.n)
    .maybeSingle();
  if (error) throw error;
  if (!data) return false;
  return data.created_by === me && data.base === v.base && data.change === v.change && editsKey(asEdits(data.edits)) === editsKey(asEdits(v.edits as unknown as Json));
}

/**
 * 記録する(SPEC §4)。変えた点があれば先に新しい版を作り、記録・次への一言・(また作るなら)定番を保存する。
 * 家族が同時に記録して版の番号が重なったら、読み直してもう一度押してもらう。
 *
 * 複数の行を順に書くので、途中で失敗してもやり直せるようにする(docs/MONOREPO.md「複数行の保存」。#487):
 * - 記録の id(`values.id`)と写真のパスは端末で決めてあり、やり直しで同じ行・同じファイルになる(重なりは成功とみなす)。
 * - 版が重なったときは、前の試行で自分が作った同じ版なら、そのまま続ける(「ほかの家族が…」と出さない)。
 * - 版を作ったあとに写真・記録で失敗したら、作った版を消して戻す(記録の無い版を残さない)。
 *   記録がすでに入っていれば、外部キーが版の削除を止めるので、記録の指す版は消えない。
 */
export async function saveRecord(recipeId: string, plan: RecordPlan, values: RecordValues): Promise<void> {
  const problem = validateRecordEdits(values.edits);
  if (problem) throw new Error(problem);
  const supabase = getSupabaseClient();
  if (plan.newVersion) {
    const v = plan.newVersion;
    const { error } = await supabase
      .from("gohan_versions")
      .insert({ recipe_id: recipeId, n: v.n, base: v.base, change: v.change, edits: v.edits as unknown as Json });
    if (isDuplicate(error) && !(await isOwnEarlierVersion(recipeId, v))) {
      throw new Error("ほかの家族が同時に記録しました。画面を開き直して、もう一度記録してください。");
    }
    if (error && !isDuplicate(error)) throw error;
  }
  let photoPath: string | null = null;
  try {
    if (values.photo) {
      const me = await requireUserId();
      const image = await resizeImage(values.photo, PHOTO_MAX_SIDE);
      photoPath = `${me}/${recipeId}/${values.id}.jpg`;
      const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(photoPath, image.blob, { contentType: "image/jpeg", upsert: false });
      if (error && !String(error.message).includes("exists")) throw error;
    }
    const { error: logError } = await supabase.from("gohan_logs").insert({
      id: values.id,
      recipe_id: recipeId,
      version: plan.version,
      made_on: values.madeOn,
      ratings: values.ratings,
      reactions: values.reactions,
      photo_path: photoPath,
    });
    if (logError && !isDuplicate(logError)) {
      if (photoPath) await removeFiles([photoPath]).catch((e) => reportHandledError("record/gohan-log-photo-undo", e));
      throw logError;
    }
  } catch (e) {
    if (plan.newVersion) await removeUnusedVersion(recipeId, plan.newVersion.n);
    throw e;
  }
  await updateRecipeRow(recipeId, { next_note: values.next.trim(), ...(plan.promote && plan.newVersion ? { best_version: plan.newVersion.n } : {}) });
}

/** 記録の保存に失敗したとき、この記録のために作った版を消す(できなくても、やり直しで同じ版を使うので、失敗は報告だけ)。 */
async function removeUnusedVersion(recipeId: string, n: number): Promise<void> {
  try {
    const me = await requireUserId();
    const { error } = await getSupabaseClient().from("gohan_versions").delete().eq("recipe_id", recipeId).eq("n", n).eq("created_by", me);
    if (error) reportHandledError("record/gohan-version-undo", error);
  } catch (e) {
    reportHandledError("record/gohan-version-undo", e);
  }
}

/** 記録を取り消す。記録→写真の実体→(その記録で作られた版)の順に消す(#732)。定番だった版は DB が元の版に戻す。 */
export async function undoRecord(recipe: Recipe, logs: readonly Log[], log: Log): Promise<void> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("gohan_logs").delete().eq("id", log.id).select("id");
  if (error) throw error;
  if (log.photoPath && (data ?? []).length > 0) await removeFilesAfterRows([log.photoPath]);
  const n = versionToRemoveOnUndo(recipe, logs, log);
  if (n !== null) {
    const { error: versionError } = await supabase.from("gohan_versions").delete().eq("recipe_id", recipe.id).eq("n", n);
    if (versionError) throw versionError;
  }
}

/** 写真の表示用の URL(1時間有効)。 */
export async function signedPhotoUrls(paths: readonly string[]): Promise<Map<string, string>> {
  const list = [...new Set(paths.filter(Boolean))];
  const map = new Map<string, string>();
  if (list.length === 0) return map;
  const { data, error } = await getSupabaseClient().storage.from(PHOTO_BUCKET).createSignedUrls(list, 3600);
  if (error) throw error;
  for (const item of data ?? []) if (item.path && item.signedUrl) map.set(item.path, item.signedUrl);
  return map;
}

/** 見られる利用者の呼び名(自分と、同じ家族で呼び名を保存した人)。 */
export async function listDisplayNames(): Promise<Map<string, string>> {
  const { data, error } = await getSupabaseClient().from("gohan_user_settings").select("user_id, display_name");
  if (error) throw error;
  const map = new Map<string, string>();
  for (const row of data ?? []) if (row.display_name) map.set(row.user_id, row.display_name);
  return map;
}
