import type { Drink, Tasting } from "./types";

/** 書き出しの中身(人が読める形)。自分が見られるお酒と記録。写真は含まない。 */
export function exportText(drinks: readonly Drink[] = [], tastings: readonly Tasting[] = []): string {
  const data = {
    app: "お酒ノート",
    exportedAt: new Date().toISOString(),
    drinks: drinks.map((d) => ({
      name: d.name,
      kind: d.kind,
      wineColor: d.wineColor,
      origin: d.origin,
      tastings: tastings
        .filter((t) => t.drinkId === d.id)
        .map((t) => ({ tastedOn: t.tastedOn, rating: t.rating, body: t.body, axis: t.axis, cups: t.cups, scene: t.scene, memo: t.memo })),
    })),
  };
  return JSON.stringify(data, null, 2);
}
