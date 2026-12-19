// 記録の入力(docs/SPEC.md §4)の、画面から切り離した部分: 下書きの形・検査・同じお酒の見つけ方。
import { normalizeName } from "./famous";
import { defaultCountry, JAPAN } from "./origins";
import type { Cups, Kind, Rating, Scene, Step, WineColor } from "./kinds";
import { NO_ORIGIN, type Drink, type Origin, type Tasting } from "./types";

export const MAX_NAME_LENGTH = 80;
export const MAX_MEMO_LENGTH = 500;
/** 名前の候補の最大数。 */
export const MAX_CANDIDATES = 8;

export type RecordDraft = {
  /** 登録済みのお酒に記録を足すとき、そのお酒の id。新しく登録するときは null */
  drinkId: string | null;
  kind: Kind;
  name: string;
  wineColor: WineColor | null;
  origin: Origin;
  shared: boolean;
  tastedOn: string;
  rating: Rating | null;
  body: Step | null;
  axis: Step | null;
  cups: Cups;
  scene: Scene;
  memo: string;
};

/** 開いたときの下書き。飲んだ日は今日、量は1杯、場所は家。味と評価は自分で選ぶ(既定なし)。 */
export function newDraft(today: string, kind: Kind = "sake"): RecordDraft {
  return {
    drinkId: null,
    kind,
    name: "",
    wineColor: null,
    origin: originFor(kind, NO_ORIGIN),
    shared: false,
    tastedOn: today,
    rating: null,
    body: null,
    axis: null,
    cups: 1,
    scene: "home",
    memo: "",
  };
}

/** 種類を変えたときの産地: 日本酒は日本だけ。ほかの種類へ変えたら、日本酒の既定の「日本」は外す。 */
export function originFor(kind: Kind, current: Origin): Origin {
  if (kind === "sake") return { country: JAPAN, pref: current.country === JAPAN ? current.pref : null, region: null };
  if (current.country === defaultCountry("sake") && current.pref === null) return NO_ORIGIN;
  return current;
}

/** 入力の不足・誤りがある欄(#515。欄の近くに理由を出し、その欄へ移る)。 */
export type DraftField = "name" | "tastedOn" | "rating" | "body" | "axis" | "memo";

/** 記録を保存できない理由と、その欄(なければ null)。 */
export function validateDraftField(draft: RecordDraft, today: string): { field: DraftField; message: string } | null {
  if (draft.drinkId === null) {
    const name = draft.name.trim();
    if (!name) return { field: "name", message: "お酒の名前を入れてください" };
    if (name.length > MAX_NAME_LENGTH) return { field: "name", message: `名前は${MAX_NAME_LENGTH}文字以内で入力してください` };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.tastedOn)) return { field: "tastedOn", message: "飲んだ日を選んでください" };
  if (draft.tastedOn > today) return { field: "tastedOn", message: "飲んだ日は今日までにしてください" };
  if (draft.rating === null) return { field: "rating", message: "「どうだった?」を選んでください" };
  if (draft.body === null) return { field: "body", message: "「飲みごたえは?」を選んでください" };
  if (draft.axis === null) return { field: "axis", message: "味を選んでください" };
  if (draft.memo.length > MAX_MEMO_LENGTH) return { field: "memo", message: `ひとことは${MAX_MEMO_LENGTH}文字以内で入力してください` };
  return null;
}

/** 記録を保存できない理由(なければ null)。 */
export function validateDraft(draft: RecordDraft, today: string): string | null {
  return validateDraftField(draft, today)?.message ?? null;
}

/** 名前を入力したときの候補: 名前に入力した文字を含む、見えるお酒(全種類。選んでいる種類を上に)。 */
export function nameCandidates(drinks: readonly Drink[], text: string, kind: Kind, max: number = MAX_CANDIDATES): Drink[] {
  const q = normalizeName(text);
  if (!q) return [];
  const hits = drinks.filter((d) => normalizeName(d.name).includes(q));
  const rank = (d: Drink) => (d.kind === kind ? 0 : 1);
  return hits
    .map((d, i) => ({ d, i }))
    .sort((a, b) => rank(a.d) - rank(b.d) || a.i - b.i)
    .slice(0, max)
    .map((x) => x.d);
}

/** 同じ種類・同じ名前のお酒(見える範囲)。あれば、新しく作らずに、そのお酒へ記録を足す。 */
export function findSameDrink(drinks: readonly Drink[], kind: Kind, name: string): Drink | null {
  const key = normalizeName(name);
  if (!key) return null;
  return drinks.find((d) => d.kind === kind && normalizeName(d.name) === key) ?? null;
}

// ---- 記録を直す(#599) ----

/** 直す画面の下書き: その記録とお酒の今の内容を入れた状態。 */
export function draftFromTasting(drink: Drink, tasting: Tasting): RecordDraft {
  return {
    drinkId: drink.id,
    kind: drink.kind,
    name: drink.name,
    wineColor: drink.wineColor,
    origin: drink.origin,
    shared: drink.shared,
    tastedOn: tasting.tastedOn,
    rating: tasting.rating,
    body: tasting.body,
    axis: tasting.axis,
    cups: tasting.cups,
    scene: tasting.scene,
    memo: tasting.memo ?? "",
  };
}

/**
 * 直すときの検査。お酒を登録した本人(canEditDrink)は名前も確かめる。
 * 家族のお酒に付けた自分の記録では、お酒の欄は直さないので、名前は確かめない。
 */
export function validateEditDraftField(draft: RecordDraft, today: string, canEditDrink: boolean): { field: DraftField; message: string } | null {
  return validateDraftField({ ...draft, drinkId: canEditDrink ? null : draft.drinkId }, today);
}

/** お酒の欄(名前・種類・ワインの色・産地)が、登録済みの内容から変わったか。 */
export function drinkFieldsChanged(drink: Drink, draft: RecordDraft): boolean {
  const wineColor = draft.kind === "wine" ? draft.wineColor : null;
  return (
    drink.name !== draft.name.trim() ||
    drink.kind !== draft.kind ||
    drink.wineColor !== wineColor ||
    drink.origin.country !== draft.origin.country ||
    drink.origin.pref !== draft.origin.pref ||
    drink.origin.region !== draft.origin.region
  );
}

/** 名前を直した結果、ほかの登録済みのお酒と同じ種類・同じ名前になるとき、そのお酒(別のお酒として残す。知らせるだけ)。 */
export function sameNameOther(drinks: readonly Drink[], draft: RecordDraft): Drink | null {
  const key = normalizeName(draft.name);
  if (!key) return null;
  return drinks.find((d) => d.id !== draft.drinkId && d.kind === draft.kind && normalizeName(d.name) === key) ?? null;
}

/** 端末に残した下書きの形を確かめる。 */
export function isRecordDraft(v: unknown): v is RecordDraft {
  const d = v as Partial<RecordDraft> | null;
  return !!d && typeof d.kind === "string" && typeof d.name === "string" && typeof d.tastedOn === "string" && typeof d.memo === "string" && typeof d.origin === "object" && d.origin !== null;
}
