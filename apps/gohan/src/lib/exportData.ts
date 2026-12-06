import { categoryOf, ratingLabel, reactionLabel, type Log, type Recipe } from "@/lib/recipes";

interface Person {
  id: string;
  name: string;
}

/** 書き出しの中身(人が読める形。id は名前に置き換える)。 */
export function exportText(recipes: readonly Recipe[], logs: readonly Log[], adults: readonly Person[], kids: readonly Person[]): string {
  const adult = (id: string) => adults.find((a) => a.id === id)?.name ?? "元メンバー";
  const kid = (id: string) => kids.find((k) => k.id === id)?.name ?? "お子さま";
  const data = {
    app: "ごはんノート",
    exportedAt: new Date().toISOString(),
    recipes: [...recipes]
      .sort((a, b) => a.no - b.no)
      .map((r) => ({
        no: r.no,
        name: r.name,
        category: categoryOf(r.category).label,
        body: r.body,
        url: r.url,
        source: r.source,
        best: r.best,
        next: r.next,
        hidden: r.hidden,
        versions: r.versions.map((v) => ({ n: v.n, base: v.base, change: v.change, edits: v.edits })),
        records: logs
          .filter((l) => l.recipeId === r.id)
          .map((l) => ({
            madeOn: l.madeOn,
            version: l.version,
            ratings: Object.fromEntries(Object.entries(l.ratings).map(([id, v]) => [adult(id), ratingLabel(v)])),
            reactions: Object.fromEntries(Object.entries(l.reactions).map(([id, v]) => [kid(id), reactionLabel(v)])),
            hasPhoto: !!l.photoPath,
          })),
      })),
  };
  return JSON.stringify(data, null, 2);
}
