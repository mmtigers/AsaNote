// 消す前の確認文(#516)。何を消すか(日付・名前)と、一緒に消えるもの(写真・家族の記録)を書く。
type TastingLite = { tastedOn: string; photoPath: string | null; createdBy: string };

/** 記録を消す確認文(#516)。どの日の記録か・写真も消えるかを書く。 */
export function removeTastingMessage(t: Pick<TastingLite, "tastedOn" | "photoPath"> | null): string {
  if (!t) return "この記録を消します。元に戻せません。";
  const day = t.tastedOn.replaceAll("-", "/");
  return `${day} の記録を消します。${t.photoPath ? "写真も消えます。" : ""}元に戻せません。`;
}

/** お酒を消す確認文(#516)。自分の記録・家族の記録の件数と写真が一緒に消えることを書く。 */
export function removeDrinkMessage(name: string, tastings: TastingLite[], me: string | null): string {
  const mineCount = tastings.filter((t) => t.createdBy === me).length;
  const familyCount = tastings.length - mineCount;
  const parts = [`あなたの記録${mineCount}件`];
  if (familyCount > 0) parts.push(`家族の記録${familyCount}件`);
  const photos = tastings.some((t) => t.photoPath) ? "・写真" : "";
  return `「${name}」と、${parts.join("・")}${photos}を消します。元に戻せません。`;
}
