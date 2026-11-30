// 作品の種類と額縁(docs/SPEC.md §5.3・§6.1)。表示名は、ここ1か所で持つ(DB には英語の値を保存する)。

export const WORK_KINDS = [
  { value: "drawing", label: "絵" },
  { value: "craft", label: "工作" },
  { value: "calligraphy", label: "書写・文字" },
  { value: "other", label: "その他" },
] as const;
export type WorkKind = (typeof WORK_KINDS)[number]["value"];

export const FRAMES = [
  { value: "copper", label: "銅" },
  { value: "silver", label: "銀" },
  { value: "gold", label: "金" },
] as const;
export type FrameStyle = (typeof FRAMES)[number]["value"];

/** 新しく収蔵する作品の額縁。 */
export const DEFAULT_FRAME: FrameStyle = "copper";

/** DB・端末の控えにある値を額縁にする。昔の値(木・白・黒・カラフル・自動)は、見た目の近い銅・銀・金に読み替える。 */
export function normalizeFrame(value: string): FrameStyle {
  switch (value) {
    case "silver":
    case "white":
    case "black":
      return "silver";
    case "gold":
    case "color":
      return "gold";
    default:
      return "copper";
  }
}

export function kindLabel(kind: WorkKind): string {
  return WORK_KINDS.find((k) => k.value === kind)?.label ?? "その他";
}

export function frameLabel(frame: FrameStyle): string {
  return FRAMES.find((f) => f.value === frame)?.label ?? "銅";
}

export const MAX_TITLE_LENGTH = 50;
export const MAX_MEMO_LENGTH = 200;
