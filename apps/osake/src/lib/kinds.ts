// お酒の種類・味の言葉・記録の選択肢(docs/SPEC.md §4)。画面にも計算にも、ここの言葉を使う。

export const KINDS = ["sake", "wine", "beer", "spirits"] as const;
export type Kind = (typeof KINDS)[number];

export function isKind(value: unknown): value is Kind {
  return typeof value === "string" && (KINDS as readonly string[]).includes(value);
}

export const KIND_LABEL: Record<Kind, string> = {
  sake: "日本酒",
  wine: "ワイン",
  beer: "ビール",
  spirits: "焼酎・ウイスキー",
};

export const KIND_ICON: Record<Kind, string> = {
  sake: "🍶",
  wine: "🍷",
  beer: "🍺",
  spirits: "🥃",
};

/** 5段階の値(1〜5)。DB の axis・body に入る。 */
export type Step = 1 | 2 | 3 | 4 | 5;
export const STEPS: readonly Step[] = [1, 2, 3, 4, 5];

export function isStep(value: unknown): value is Step {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;
}

/** 地図の上の位置(0〜100)。5段階を 10 / 30 / 50 / 70 / 90 に置く。 */
export const STEP_POSITION: Record<Step, number> = { 1: 10, 2: 30, 3: 50, 4: 70, 5: 90 };

/** 地図の位置(0〜100)に、いちばん近い5段階を返す。 */
export function stepOfPosition(position: number): Step {
  const i = Math.max(0, Math.min(4, Math.round((position - 10) / 20)));
  return (i + 1) as Step;
}

// 種類ごとの味(地図のヨコ)。聞き方・5段階の言葉・地図の左右の言葉。
type AxisWords = {
  question: string;
  /** 5段階のボタンの言葉(1〜5の順) */
  steps: readonly [string, string, string, string, string];
  /** 地図の左右の言葉 */
  ends: readonly [string, string];
  /** 記録の味の表示の頭に付ける言葉(日本酒は付けない) */
  prefix: string;
};

const MILD_STEPS = ["ひかえめ", "ややひかえめ", "ふつう", "やや強め", "強め"] as const;

export const AXIS: Record<Kind, AxisWords> = {
  sake: {
    question: "甘口? 辛口?",
    steps: ["甘口", "やや甘口", "ふつう", "やや辛口", "辛口"],
    ends: ["甘口", "辛口"],
    prefix: "",
  },
  wine: {
    question: "すっぱさは?",
    steps: MILD_STEPS,
    ends: ["すっぱさ ひかえめ", "すっぱさ 強め"],
    prefix: "すっぱさ ",
  },
  beer: {
    question: "にがさは?",
    steps: MILD_STEPS,
    ends: ["にがさ ひかえめ", "にがさ 強め"],
    prefix: "にがさ ",
  },
  spirits: {
    question: "香りのクセは?",
    steps: MILD_STEPS,
    ends: ["香りのクセ ひかえめ", "香りのクセ 強め"],
    prefix: "香りのクセ ",
  },
};

/** 飲みごたえ(地図のタテ)。 */
export const BODY = {
  question: "飲みごたえは?",
  steps: ["軽い", "やや軽い", "ふつう", "ややしっかり", "しっかり"] as const,
  /** 地図の下と上の言葉 */
  ends: ["軽い", "しっかり"] as const,
};

/** どうだった?(DB の rating。1 = また飲みたい / 2 = ふつう / 3 = もういい。SPEC §8 の並びのまま) */
export type Rating = 1 | 2 | 3;
export const RATING_LABEL: Record<Rating, string> = { 1: "また飲みたい", 2: "ふつう", 3: "もういい" };
export const LIKED: Rating = 1;

export function isRating(value: unknown): value is Rating {
  return value === 1 || value === 2 || value === 3;
}

/** どれくらい飲んだ?(1杯 / 2〜3杯 / たくさん) */
export type Cups = 1 | 2 | 3;
export const CUPS_LABEL: Record<Cups, string> = { 1: "1杯", 2: "2〜3杯", 3: "たくさん" };
/** 杯数のめやす(正確な量とは言わない) */
export const CUPS_APPROX: Record<Cups, number> = { 1: 1, 2: 2.5, 3: 4 };

export function isCups(value: unknown): value is Cups {
  return value === 1 || value === 2 || value === 3;
}

export const SCENES = ["home", "out", "trip", "gift"] as const;
export type Scene = (typeof SCENES)[number];
export const SCENE_LABEL: Record<Scene, string> = {
  home: "家",
  out: "外食・飲み会",
  trip: "旅先",
  gift: "もらい物",
};

export const WINE_COLORS = ["red", "white", "rose", "sparkling"] as const;
export type WineColor = (typeof WINE_COLORS)[number];
export const WINE_COLOR_LABEL: Record<WineColor, string> = {
  red: "赤",
  white: "白",
  rose: "ロゼ",
  sparkling: "泡",
};

/** 記録の味を、入力と同じ言葉で出す(例「やや辛口・飲みごたえ 軽い」)。 */
export function tasteText(kind: Kind, axis: Step, body: Step): string {
  const a = AXIS[kind];
  return `${a.prefix}${a.steps[axis - 1]}・飲みごたえ ${BODY.steps[body - 1]}`;
}
