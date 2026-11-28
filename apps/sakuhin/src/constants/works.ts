// 作品の種類と額縁(docs/SPEC.md §5.3・§6.1)。表示名は、ここ1か所で持つ(DB には英語の値を保存する)。

export const WORK_KINDS = [
  { value: "drawing", label: "絵" },
  { value: "craft", label: "工作" },
  { value: "calligraphy", label: "書写・文字" },
  { value: "other", label: "その他" },
] as const;
export type WorkKind = (typeof WORK_KINDS)[number]["value"];

export const FRAMES = [
  { value: "wood", label: "木" },
  { value: "white", label: "白" },
  { value: "black", label: "黒" },
  { value: "gold", label: "金" },
  { value: "color", label: "カラフル" },
] as const;
export type FrameStyle = (typeof FRAMES)[number]["value"];
export type FrameChoice = "auto" | FrameStyle;

/** 「自動」の額縁: 書写・文字は黒、それ以外は木(§11 D12)。 */
export function autoFrame(kind: WorkKind): FrameStyle {
  return kind === "calligraphy" ? "black" : "wood";
}

export function resolveFrame(frame: FrameChoice, kind: WorkKind): FrameStyle {
  return frame === "auto" ? autoFrame(kind) : frame;
}

export function kindLabel(kind: WorkKind): string {
  return WORK_KINDS.find((k) => k.value === kind)?.label ?? "その他";
}

export function frameLabel(frame: FrameStyle): string {
  return FRAMES.find((f) => f.value === frame)?.label ?? "木";
}

export const MAX_TITLE_LENGTH = 50;
export const MAX_MEMO_LENGTH = 200;
