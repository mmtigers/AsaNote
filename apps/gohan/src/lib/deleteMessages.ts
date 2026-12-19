import { logsOf, versionToRemoveOnUndo, type Log, type Recipe } from "./recipes";

// 消す・取り消す前の確認文(#516)。何を(日付・名前)と、一緒に消えるもの(写真・版・記録)を書く。

const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

/** 記録の「取り消す」の確認文。例「12/3 の記録を取り消します。写真と、この記録で作った v3 も消えます。」 */
export function undoRecordMessage(recipe: Pick<Recipe, "versions">, logs: readonly Log[], log: Log): string {
  const n = versionToRemoveOnUndo(recipe, logs, log);
  const also = [log.photoPath ? "写真" : null, n !== null ? `この記録で作った v${n} ` : null].filter(Boolean);
  const tail = also.length > 0 ? `${also.join("と、")}も消えます。` : "";
  return `${md(log.madeOn)} の記録を取り消します。${tail}元に戻せません。`;
}

/** レシピを消す確認文。記録・版・写真の件数を書く。 */
export function deleteRecipeMessage(recipe: Pick<Recipe, "id" | "name" | "versions" | "shots">, logs: readonly Log[]): string {
  const mine = logsOf(recipe.id, logs);
  const parts: string[] = [];
  if (mine.length > 0) parts.push(`記録${mine.length}件`);
  if (recipe.versions.length > 1) parts.push(`版${recipe.versions.length}つ`);
  if (recipe.shots.length > 0 || mine.some((l) => l.photoPath)) parts.push("写真");
  const tail = parts.length > 0 ? `${parts.join("・")}も一緒に消えます。` : "";
  return `「${recipe.name}」のレシピを消します。${tail}元に戻せません。`;
}
