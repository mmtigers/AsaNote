// 記録(登録のシート)の入力の形と検査(docs/SPEC.md §4・§5.3)。
import type { Place, Rating, WithWhom } from "./types";

export const MAX_NAME = 80;
export const MAX_MEMO = 500;
export const MAX_WANT_NOTE = 200;
export const MAX_PHOTOS = 6;

export interface RecordDraft {
  /** 登録済みの場所に足すとき、その場所。新しい場所のときは null */
  placeId: string | null;
  /** 「行きたい」から来たとき、その場所(保存すると行ったに変わる) */
  wantedId: string | null;
  name: string;
  /** 場所の検索(Google)で選んだときの場所のID。手で入力したときは null */
  gPlaceId: string | null;
  country: string;
  pref: string | null;
  city: string | null;
  visitedOn: string;
  withWhom: WithWhom[];
  childIds: string[];
  memo: string;
  rating: Rating | null;
  shared: boolean;
}

export function newDraft(today: string): RecordDraft {
  return { placeId: null, wantedId: null, name: "", gPlaceId: null, country: "JP", pref: null, city: null, visitedOn: today, withWhom: [], childIds: [], memo: "", rating: null, shared: false };
}

/** 登録済みの場所に「行った日を足す」ときの始まりの形。 */
export function draftForPlace(place: Place, today: string): RecordDraft {
  return { ...newDraft(today), placeId: place.id, name: place.name, gPlaceId: place.gPlaceId, country: place.country, pref: place.pref, city: place.city, shared: place.shared };
}

/**
 * 入力中の下書きを、登録済みの場所に「行った日を足す」形にする(#615)。場所の項目だけを入れ、行った日・誰と・ひとこと・評価はそのまま残す。
 */
export function withPlace(draft: RecordDraft, place: Place): RecordDraft {
  return { ...draft, placeId: place.id, wantedId: null, name: place.name, gPlaceId: place.gPlaceId, country: place.country, pref: place.pref, city: place.city, shared: place.shared };
}

/** 入力中の下書きを、「行きたい」の場所を「行った」にする形にする。場所の項目だけを入れる(共有は行きたいのときのまま)。 */
export function withWantedPlace(draft: RecordDraft, place: Place): RecordDraft {
  return { ...withPlace(draft, place), placeId: null, wantedId: place.id, shared: true };
}

/** 「別の場所にする」(#615): 場所の項目だけを新しい場所の入力に戻す。行った日・誰と・ひとこと・評価はそのまま残す。 */
export function clearPlace(draft: RecordDraft): RecordDraft {
  return { ...draft, placeId: null, wantedId: null, name: "", gPlaceId: null, country: "JP", pref: null, city: null, shared: false };
}

/** 「行きたい」から「行った」へ。名前・都道府県・市区町村を入れ、共有は行きたいのときのまま(常に共有)。 */
export function draftFromWanted(place: Place, today: string): RecordDraft {
  return { ...draftForPlace(place, today), placeId: null, wantedId: place.id, shared: true };
}

/** 問題があれば日本語のメッセージを返す。today は端末の今日(YYYY-MM-DD)。 */
export function validateDraft(d: RecordDraft, today: string): string | null {
  const name = d.name.trim();
  if (!name) return "場所の名前を入力してください";
  if (name.length > MAX_NAME) return `場所の名前は${MAX_NAME}文字以内で入力してください`;
  if (d.country === "JP" && !d.pref) return "都道府県を選んでください";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.visitedOn)) return "行った日を入力してください";
  if (d.visitedOn > today) return "行った日に未来の日付は入れられません";
  if (d.memo.length > MAX_MEMO) return `ひとことは${MAX_MEMO}文字以内で入力してください`;
  if (!d.rating) return "どうだったかを選んでください";
  return null;
}

/** 「行きたい」を足す入力の検査。 */
export function validateWant(input: { name: string; country: string; pref: string | null; note: string }): string | null {
  const name = input.name.trim();
  if (!name) return "場所の名前を入力してください";
  if (name.length > MAX_NAME) return `場所の名前は${MAX_NAME}文字以内で入力してください`;
  if (input.country === "JP" && !input.pref) return "都道府県を選んでください";
  if (input.note.length > MAX_WANT_NOTE) return `行きたい理由は${MAX_WANT_NOTE}文字以内で入力してください`;
  return null;
}
