// 記録の入力(docs/SPEC.md §4)の、画面から切り離した部分: 下書きの形・検査・同じお酒の見つけ方。
import { normalizeName } from "./famous";
import { defaultCountry, JAPAN } from "./origins";
import type { Cups, Kind, Rating, Scene, Step, WineColor } from "./kinds";
import { NO_ORIGIN, type Drink, type Origin } from "./types";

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
