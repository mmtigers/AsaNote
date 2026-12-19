import type { KadenState } from "./state";

/** 読み込みの確認の本文(#589)。いまの記録と、貼り付けた記録の件数を並べる。 */
export function importMessage(now: KadenState, next: KadenState): string {
  return (
    `いまの記録（家電${now.emps.length}台・できごと${now.events.length}件・写真${now.photos.length}枚）を、` +
    `貼り付けた記録（家電${next.emps.length}台・できごと${next.events.length}件）に置き換えます。` +
    "写真は引き継がれません。家族の画面も変わります。元に戻せません。" +
    "念のため、先に「書き出す」でいまの記録を残しておくと安心です。"
  );
}
