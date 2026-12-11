// 画面をまたいで渡す、小さな知らせ(「記録しました」)と、直前に記録したお酒の種類。
// 保存すると、開いていた画面に戻る(SPEC §5)。戻った先で一度だけ読む。メモリの中だけで持つ(端末には残さない)。
import type { Kind } from "./kinds";

let pendingMessage: string | null = null;
let pendingKind: Kind | null = null;

export function setFlash(message: string, kind?: Kind): void {
  pendingMessage = message;
  pendingKind = kind ?? null;
}

/** 渡された知らせを取り出す(取り出すと消える)。 */
export function takeFlash(): { message: string; kind: Kind | null } | null {
  if (pendingMessage === null) return null;
  const out = { message: pendingMessage, kind: pendingKind };
  pendingMessage = null;
  pendingKind = null;
  return out;
}
