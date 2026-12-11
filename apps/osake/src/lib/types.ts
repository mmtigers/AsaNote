// お酒ノートの値の形(DB の行を、画面と計算が使う形にしたもの)。
import type { Cups, Kind, Rating, Scene, Step, WineColor } from "./kinds";

/** 産地。国は ISO 3166 の数字3桁(スコットランドだけ "sct")。都道府県は "01"〜"47"(日本のときだけ)。 */
export type Origin = {
  country: string | null;
  pref: string | null;
  region: string | null;
};

export const NO_ORIGIN: Origin = { country: null, pref: null, region: null };

export type Drink = {
  id: string;
  kind: Kind;
  name: string;
  wineColor: WineColor | null;
  origin: Origin;
  shared: boolean;
  createdBy: string;
  createdAt: string;
};

export type Tasting = {
  id: string;
  drinkId: string;
  createdBy: string;
  /** 飲んだ日(YYYY-MM-DD) */
  tastedOn: string;
  rating: Rating;
  body: Step;
  axis: Step;
  cups: Cups;
  scene: Scene;
  memo: string | null;
  photoPath: string | null;
  createdAt: string;
};
