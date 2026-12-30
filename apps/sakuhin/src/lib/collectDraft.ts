"use client";

import type { WorkInput } from "@/lib/db/works";
import type { Quad } from "@/lib/image/perspective";
import { runInStore } from "@/lib/localDb";

// 収蔵の入力途中の内容を、この端末に残す(docs/SPEC.md §7)。画面を閉じても、通信できずに保存に失敗しても、
// 次に「収蔵する」を開いたときに続きから収蔵できるようにする。残すのは1件だけ(作品の情報の画面まで進んだもの)。
// 補正した写真(JPEG)を含むので、localStorage ではなく IndexedDB に置く。
// 別の人がログインした端末で出さないよう、ログインしていた人の id も残し、ログアウト・退会で消す。

const KEY = "collect";

export interface CollectDraft {
  userId: string;
  form: WorkInput;
  /** 補正した写真(JPEG)。 */
  image: Blob;
  /** 補正前の写真(JPEG)と四隅の点。再開したあとも補正し直せるように残す。以前の版で残した下書きには無い。 */
  original?: { image: Blob; quad: Quad };
  wasCorrected: boolean;
  savedAt: string;
}

export async function saveCollectDraft(draft: CollectDraft): Promise<void> {
  await runInStore("drafts", "readwrite", (store) => store.put(draft, KEY));
}

/** その人の下書き。無い・別の人のものなら null。 */
export async function loadCollectDraft(userId: string): Promise<CollectDraft | null> {
  const draft = (await runInStore<CollectDraft | undefined>("drafts", "readonly", (store) => store.get(KEY))) ?? null;
  return draft && draft.userId === userId ? draft : null;
}

export async function clearCollectDraft(): Promise<void> {
  await runInStore("drafts", "readwrite", (store) => store.delete(KEY));
}
