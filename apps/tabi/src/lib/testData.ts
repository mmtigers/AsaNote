// テスト用の場所・記録を手早く作る。
import type { Place, Rating, Visit, WithWhom } from "./types";

export function visit(over: Partial<Visit> & { visitedOn: string }): Visit {
  return {
    id: `v-${over.visitedOn}-${Math.random().toString(36).slice(2, 7)}`,
    placeId: "p",
    createdBy: "me",
    withWhom: [],
    childIds: [],
    memo: null,
    ratings: {},
    photoPaths: [],
    ...over,
  };
}

export function place(over: Partial<Place> & { id: string; name: string }): Place {
  return {
    createdBy: "me",
    country: "JP",
    pref: null,
    city: null,
    cityCode: null,
    gPlaceId: null,
    wanted: false,
    wantNote: null,
    shared: false,
    createdAt: "2026-01-01T00:00:00Z",
    visits: [],
    ...over,
  };
}

export const visitOn = (day: string, rating?: Rating, who: WithWhom[] = []): Visit =>
  visit({ visitedOn: day, withWhom: who, ratings: rating ? { me: rating } : {} });
