// 単体テストで使う、お酒と記録の作り方。
import type { Cups, Kind, Rating, Step } from "./kinds";
import type { Drink, Origin, Tasting } from "./types";

let seq = 0;
const nextId = (prefix: string) => `${prefix}-${String(++seq).padStart(4, "0")}`;

export function drink(over: Partial<Drink> & { kind?: Kind } = {}): Drink {
  const id = over.id ?? nextId("d");
  return {
    id,
    kind: "sake",
    name: `お酒 ${id}`,
    wineColor: null,
    origin: { country: null, pref: null, region: null },
    shared: false,
    createdBy: "me",
    createdAt: "2026-12-01T00:00:00Z",
    ...over,
  };
}

export function tasting(
  drinkId: string,
  over: Partial<Omit<Tasting, "drinkId">> & { rating?: Rating; axis?: Step; body?: Step; cups?: Cups } = {},
): Tasting {
  return {
    id: nextId("t"),
    drinkId,
    createdBy: "me",
    tastedOn: "2026-12-01",
    rating: 2,
    body: 3,
    axis: 3,
    cups: 1,
    scene: "home",
    memo: null,
    photoPath: null,
    createdAt: "2026-12-01T00:00:00Z",
    ...over,
  };
}

export const japan = (pref: string): Origin => ({ country: "392", pref, region: null });
export const abroad = (country: string, region: string | null = null): Origin => ({ country, pref: null, region });
