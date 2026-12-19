import { formatDateLabel } from "../platform/date";

// あさ・よるの記録を消す前の確認文(#516・#517)。どの日・どの子の記録か、一緒に消えるもの(写真)を書く。
// 消したあとしばらくは「元に戻す」で戻せる(useUndoableDelete)ので、「元に戻せません」とは書かない。
export function deleteRecordMessage({ recordDate, childName, withPhotos = false }: { recordDate: string; childName?: string | null; withPhotos?: boolean }): string {
  const who = childName ? `${childName}の` : "";
  return `${formatDateLabel(recordDate)}の${who}記録を削除します。${withPhotos ? "写真も一緒に消えます。" : ""}消したすぐあとなら「元に戻す」で戻せます。`;
}
