import { parseDateInputValue } from "@note/core/platform/date";
import { KIND_LABEL, type Kind } from "./kinds";

/** これまでの画面で、絞り込みの結果が0件のときの文(#542)。日付を選んでいればその日、種類だけならその種類。 */
export function emptyFilterMessage(kind: Kind | "all", day: string | null): string {
  if (day) {
    const d = parseDateInputValue(day);
    const label = kind === "all" ? "" : `${KIND_LABEL[kind]}の`;
    return `${d.getMonth() + 1}月${d.getDate()}日の${label}記録はありません。`;
  }
  return kind === "all" ? "まだ記録がありません。" : `${KIND_LABEL[kind]}の記録はまだありません。`;
}
