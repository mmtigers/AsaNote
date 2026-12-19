// 「もう一度飲んだ」から記録の入力へ、お酒を渡す(画面をまたぐので、メモリに一度だけ持つ。保存先は作らない)。
import type { Drink } from "./types";
let pending: string | null = null;

export function setPrefillDrink(drinkId: string): void {
  pending = drinkId;
}

export function takePrefillDrink(): string | null {
  const id = pending;
  pending = null;
  return id;
}

/** 「飲みたい」の「飲んだ」から記録の入力へ、まだ登録していないお酒の名前・種類・産地を渡す。 */
export type FamousPrefill = Pick<Drink, "kind" | "name" | "origin" | "wineColor">;
let pendingFamous: FamousPrefill | null = null;

export function setPrefillFamous(value: FamousPrefill): void {
  pendingFamous = value;
}

export function takePrefillFamous(): FamousPrefill | null {
  const value = pendingFamous;
  pendingFamous = null;
  return value;
}
