import { deleteDream } from "@/lib/db/dreams";
import { clearCommentDraft, clearDreamDraft, clearFulfillDraft } from "@/lib/dreamDraft";

// ゆめの削除の「元に戻す」(#517)。詳細の画面で削除を選ぶと、一覧へ戻ってから「元に戻す」を出し、
// トーストが消えるまで本当の削除(DB・写真)を待つ(DB の表は変えない)。
// 詳細 → 一覧への受け渡しだけをここで持つ。一覧が受け取れなかったとき(別の画面へ移ったなど)は、少し待って確定する。

export interface DreamDeleteRequest {
  id: string;
  title: string;
  me: string;
}

const HANDOFF_TIMEOUT_MS = 3000;

let handoff: { request: DreamDeleteRequest; timer: ReturnType<typeof setTimeout> } | null = null;

/** 本当に消す。ゆめと、その下書き(ゆめ・叶った・コメント)を消す。 */
export async function commitDreamDelete({ id, me }: DreamDeleteRequest): Promise<void> {
  await deleteDream(id);
  clearDreamDraft(me, id);
  clearFulfillDraft(me, id);
  clearCommentDraft(me, id);
}

/** 詳細の画面から、一覧へ削除を渡す。一覧が受け取らなければ、少し待って確定する。 */
export function handOffDreamDelete(request: DreamDeleteRequest): void {
  if (handoff) {
    clearTimeout(handoff.timer);
    void commitDreamDelete(handoff.request).catch(() => undefined);
  }
  const entry = {
    request,
    timer: setTimeout(() => {
      if (handoff !== entry) return;
      handoff = null;
      void commitDreamDelete(request).catch(() => undefined);
    }, HANDOFF_TIMEOUT_MS),
  };
  handoff = entry;
}

/** 一覧の画面で、渡された削除を受け取る(1度だけ)。 */
export function takeDreamDeleteHandoff(): DreamDeleteRequest | null {
  if (!handoff) return null;
  clearTimeout(handoff.timer);
  const { request } = handoff;
  handoff = null;
  return request;
}
