// レシピ・版・記録の考え方(docs/SPEC.md §3・§4)。画面と DB から切り離した、計算だけのコード。

export type Category = "main" | "side" | "soup" | "staple" | "sweets";
export const CATEGORIES: readonly { value: Category; label: string; emoji: string }[] = [
  { value: "main", label: "主菜", emoji: "🍖" },
  { value: "side", label: "副菜", emoji: "🥗" },
  { value: "soup", label: "汁物", emoji: "🍲" },
  { value: "staple", label: "ご飯と麺", emoji: "🍜" },
  { value: "sweets", label: "お菓子", emoji: "🍰" },
];
const FALLBACK_CATEGORY = { value: "main", label: "主菜", emoji: "🍖" } as const;
export function categoryOf(value: Category): { value: Category; label: string; emoji: string } {
  return CATEGORIES.find((c) => c.value === value) ?? FALLBACK_CATEGORY;
}

export type Rating = "again" | "ok" | "meh";
export const RATINGS: readonly { value: Rating; label: string }[] = [
  { value: "again", label: "また作る" },
  { value: "ok", label: "まあまあ" },
  { value: "meh", label: "いまいち" },
];

export type Reaction = "all" | "some" | "none";
export const REACTIONS: readonly { value: Reaction; label: string }[] = [
  { value: "all", label: "完食" },
  { value: "some", label: "少し残した" },
  { value: "none", label: "食べなかった" },
];

export function ratingLabel(value: Rating): string {
  return RATINGS.find((r) => r.value === value)?.label ?? value;
}
export function reactionLabel(value: Reaction): string {
  return REACTIONS.find((r) => r.value === value)?.label ?? value;
}

/** 変えた点1つ。材料(item)は省略できる。from は前の分量(画面では線を引いて出す)。 */
export interface Edit {
  item?: string;
  from?: string;
  to: string;
}

export interface Version {
  n: number;
  /** 元の版。v1 は null。 */
  base: number | null;
  change: string;
  edits: Edit[];
}

export interface Shot {
  id: string;
  path: string;
  width: number;
  height: number;
}

export interface Recipe {
  /** はじめの20品でまだ行が無いものは `builtin:<key>`(virtual)。 */
  id: string;
  builtinKey: string | null;
  no: number;
  name: string;
  category: Category;
  body: string;
  url: string | null;
  source: string;
  best: number;
  next: string;
  hidden: boolean;
  versions: Version[];
  shots: Shot[];
  /** まだ DB に行が無い、はじめの料理。書き込むときに行を作る。 */
  virtual: boolean;
}

export interface Log {
  id: string;
  recipeId: string;
  version: number;
  /** 作った日("YYYY-MM-DD")。 */
  madeOn: string;
  /** 大人の評価(利用者の id → 評価)。 */
  ratings: Record<string, Rating>;
  /** 子どもの反応(子どもの id → 反応)。 */
  reactions: Record<string, Reaction>;
  photoPath: string | null;
  createdAt: string;
}

export const MAX_NAME_LENGTH = 50;
export const MAX_BODY_LENGTH = 5000;
export const MAX_SOURCE_LENGTH = 200;
export const MAX_URL_LENGTH = 2000;
export const MAX_NEXT_LENGTH = 100;
export const MAX_ITEM_LENGTH = 30;
export const MAX_EDIT_LENGTH = 100;
export const MAX_EDITS = 20;
export const MAX_SHOTS = 10;
/** はじめの20品の番号は 1〜20。自分で足したレシピは 21 から。 */
export const FIRST_OWN_NO = 21;

export function findVersion(recipe: Pick<Recipe, "versions">, n: number): Version | undefined {
  return recipe.versions.find((v) => v.n === n);
}

/** 定番から元の版をたどった道筋(古い順)。定番に関係ない版は入らない。輪になっていても止まる。 */
export function versionPath(recipe: Pick<Recipe, "versions" | "best">): Version[] {
  const path: Version[] = [];
  const seen = new Set<number>();
  let v = findVersion(recipe, recipe.best);
  while (v && !seen.has(v.n)) {
    seen.add(v.n);
    path.unshift(v);
    v = v.base === null ? undefined : findVersion(recipe, v.base);
  }
  return path;
}

export interface NotebookRow {
  item: string;
  /** 前の分量。最初に書き込んだ版に from が無ければ undefined。 */
  from?: string;
  to: string;
}

/**
 * ノートの「材料の書き込み」(赤ペン)。定番までの道筋の変更だけを積み上げる(SPEC §4)。
 * 同じ材料を何度も変えたら最後の値を残し、線を引く前の分量は1つ前の値にする。材料の無い変更はメモとして残す。
 */
export function notebook(recipe: Pick<Recipe, "versions" | "best">): { rows: NotebookRow[]; memos: string[] } {
  const rows = new Map<string, NotebookRow>();
  const memos: string[] = [];
  for (const v of versionPath(recipe)) {
    for (const e of v.edits) {
      const item = e.item?.trim();
      if (!item) {
        memos.push(e.to);
        continue;
      }
      const prev = rows.get(item);
      rows.delete(item);
      rows.set(item, { item, from: prev ? prev.to : e.from, to: e.to });
    }
  }
  return { rows: [...rows.values()], memos };
}

export function logsOf(recipeId: string, logs: readonly Log[]): Log[] {
  return logs
    .filter((l) => l.recipeId === recipeId)
    .sort((a, b) => (a.madeOn === b.madeOn ? a.createdAt.localeCompare(b.createdAt) : a.madeOn.localeCompare(b.madeOn)));
}

export function latestLog(recipeId: string, logs: readonly Log[]): Log | undefined {
  const list = logsOf(recipeId, logs);
  return list[list.length - 1];
}

export function timesMade(recipeId: string, logs: readonly Log[]): number {
  return logs.filter((l) => l.recipeId === recipeId).length;
}

/** レベル = 夫婦のどちらかが「また作る」を付けた記録の数(SPEC §3・G11)。 */
export function level(recipeId: string, logs: readonly Log[]): number {
  return logs.filter((l) => l.recipeId === recipeId && Object.values(l.ratings).includes("again")).length;
}

/** レベル3以上は金色。 */
export const GOLD_LEVEL = 3;

export type SortOrder = "count" | "recent" | "no";
export const SORT_ORDERS: readonly { value: SortOrder; label: string }[] = [
  { value: "count", label: "よく作る順" },
  { value: "recent", label: "最近作った順" },
  { value: "no", label: "番号順" },
];

/** 図鑑の並び(同じなら番号順)。 */
export function sortRecipes(recipes: readonly Recipe[], logs: readonly Log[], order: SortOrder): Recipe[] {
  const count = new Map<string, number>();
  const last = new Map<string, string>();
  for (const l of logs) {
    count.set(l.recipeId, (count.get(l.recipeId) ?? 0) + 1);
    const key = `${l.madeOn} ${l.createdAt}`;
    if ((last.get(l.recipeId) ?? "") < key) last.set(l.recipeId, key);
  }
  return [...recipes].sort((a, b) => {
    let d = 0;
    if (order === "count") d = (count.get(b.id) ?? 0) - (count.get(a.id) ?? 0);
    if (order === "recent") d = (last.get(b.id) ?? "").localeCompare(last.get(a.id) ?? "");
    return d || a.no - b.no;
  });
}

/** 料理名の検索(ひらがな・カタカナ・大文字小文字・空白の違いを気にしない)と、隠した料理の出し入れ。 */
export function filterRecipes(recipes: readonly Recipe[], query: string, showHidden: boolean): Recipe[] {
  const q = normalizeForSearch(query);
  return recipes.filter((r) => (showHidden || !r.hidden) && (!q || normalizeForSearch(r.name).includes(q)));
}

export function normalizeForSearch(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/** 自分で足すレシピの番号(消しても詰めない。はじめの20品の後ろから)。 */
export function nextNo(recipes: readonly Pick<Recipe, "no">[]): number {
  return Math.max(FIRST_OWN_NO - 1, ...recipes.map((r) => r.no)) + 1;
}

/** 入力された変えた点を整える(空の行を落とし、前後の空白を取る)。 */
export function normalizeEdits(edits: readonly { item: string; to: string }[]): Edit[] {
  return edits
    .map((e) => ({ item: e.item.trim(), to: e.to.trim() }))
    .filter((e) => e.to)
    .map((e) => (e.item ? { item: e.item, to: e.to } : { to: e.to }));
}

export function changeText(edits: readonly Edit[]): string {
  return edits.map((e) => (e.item ? `${e.item} ${e.to}` : e.to)).join("、");
}

export interface RecordInput {
  /** 作った版。 */
  version: number;
  edits: readonly { item: string; to: string }[];
  ratings: Record<string, Rating>;
}

export interface RecordPlan {
  /** 変えた点があれば、新しい版。 */
  newVersion: Version | null;
  /** 記録が指す版(新しい版があればそれ)。 */
  version: number;
  /** 新しい版を定番にするか(新しい版に「また作る」が付いたとき。SPEC G14)。 */
  promote: boolean;
}

/** 記録したとき、何が起きるか。前の分量(from)は、元にした版までの書き込みから補う。 */
export function planRecord(recipe: Pick<Recipe, "versions" | "best">, input: RecordInput): RecordPlan {
  const edits = normalizeEdits(input.edits);
  if (edits.length === 0) return { newVersion: null, version: input.version, promote: false };
  const before = notebook({ versions: recipe.versions, best: input.version }).rows;
  const withFrom = edits.map((e) => {
    const prev = e.item ? before.find((r) => r.item === e.item) : undefined;
    return prev ? { ...e, from: prev.to } : e;
  });
  const n = Math.max(0, ...recipe.versions.map((v) => v.n)) + 1;
  const promote = Object.values(input.ratings).includes("again");
  return { newVersion: { n, base: input.version, change: changeText(edits), edits: withFrom }, version: n, promote };
}

/**
 * 記録を取り消したとき、一緒に消す版。その記録で作られ、ほかの記録・ほかの版の元になっていない版(v1 は消さない)。
 * 定番だった場合は、DB のトリガーが元の版を定番に戻す(SPEC §4)。
 */
export function versionToRemoveOnUndo(recipe: Pick<Recipe, "versions">, logs: readonly Log[], log: Log): number | null {
  const v = findVersion(recipe, log.version);
  if (!v || v.n === 1) return null;
  if (logs.some((l) => l.id !== log.id && l.recipeId === log.recipeId && l.version === v.n)) return null;
  if (recipe.versions.some((x) => x.base === v.n)) return null;
  return v.n;
}

export interface RecipeInput {
  name: string;
  category: Category;
  body: string;
  url: string;
  source: string;
}

export function validateRecipeInput(input: RecipeInput): string | null {
  const name = input.name.trim();
  if (!name) return "料理名を入れてください";
  if (name.length > MAX_NAME_LENGTH) return `料理名は${MAX_NAME_LENGTH}文字以内で入れてください`;
  if (input.body.length > MAX_BODY_LENGTH) return `材料と作り方は${MAX_BODY_LENGTH}文字以内で入れてください`;
  if (input.source.trim().length > MAX_SOURCE_LENGTH) return `本の名前などは${MAX_SOURCE_LENGTH}文字以内で入れてください`;
  const url = input.url.trim();
  if (url && (url.length > MAX_URL_LENGTH || !/^https?:\/\/\S+$/i.test(url))) return "リンクは https:// で始まる形で入れてください";
  return null;
}

export function validateRecordEdits(edits: readonly { item: string; to: string }[]): string | null {
  const list = normalizeEdits(edits);
  if (list.length > MAX_EDITS) return `変えた点は${MAX_EDITS}個までです`;
  if (list.some((e) => (e.item?.length ?? 0) > MAX_ITEM_LENGTH)) return `材料は${MAX_ITEM_LENGTH}文字以内で入れてください`;
  if (list.some((e) => e.to.length > MAX_EDIT_LENGTH)) return `変えた点は${MAX_EDIT_LENGTH}文字以内で入れてください`;
  if (edits.some((e) => e.item.trim() && !e.to.trim())) return "材料を書いたら、どう変えたかも書いてください";
  return null;
}
