// ゆめ(yume_items の1行)の、画面に出すための決まり(docs/SPEC.md §4〜§6)。通信はしない(テストしやすいように)。

export type DreamLabel = "family" | "couple" | "self";
export type WhenKind = "year" | "age" | "trigger" | "undecided";
export type BalloonColor = "sky" | "pink" | "yellow" | "green" | "purple";

export const MAX_TITLE_LENGTH = 100;
export const MAX_MEMO_LENGTH = 2000;
export const MAX_TRIGGER_LENGTH = 50;
export const MAX_EMOJI_LENGTH = 16;
/** 叶ったときの感想(§7.1)。 */
export const MAX_FULFILLED_NOTE_LENGTH = 500;
/** 「年」の選択肢は、今年からこの年数先まで(SPEC §11 の実装時の既定)。 */
export const YEAR_RANGE = 60;
/** 「年齢」の選択肢の、いちばん上(SPEC §11 の実装時の既定)。 */
export const MAX_TARGET_AGE = 100;
/** 風船に絵が無いときの絵(SPEC §4)。 */
export const DEFAULT_EMOJI = "✨";

export const LABELS: readonly { value: DreamLabel; name: string }[] = [
  { value: "family", name: "家族みんな" },
  { value: "couple", name: "夫婦" },
  { value: "self", name: "自分" },
];

export const BALLOON_COLORS: readonly { value: BalloonColor; name: string; hex: string }[] = [
  { value: "sky", name: "空色", hex: "#5fb0e8" },
  { value: "pink", name: "ピンク", hex: "#e86a92" },
  { value: "yellow", name: "黄", hex: "#f0b44c" },
  { value: "green", name: "緑", hex: "#3fb59a" },
  { value: "purple", name: "紫", hex: "#8a8ff0" },
];

/** 色を選ばなかったときの、誰の夢かで決まる色(SPEC §4)。 */
export const LABEL_COLORS: Record<DreamLabel, BalloonColor> = { family: "sky", couple: "pink", self: "yellow" };

export interface DreamWhen {
  kind: WhenKind;
  year: number | null;
  age: number | null;
  childId: string | null;
  userId: string | null;
  trigger: string | null;
}

export interface Dream {
  id: string;
  createdBy: string;
  title: string;
  memo: string;
  label: DreamLabel;
  when: DreamWhen;
  /** null なら、誰の夢かで決まる色。 */
  color: BalloonColor | null;
  /** null なら ✨。 */
  emoji: string | null;
  fulfilledOn: string | null;
  fulfilledNote: string | null;
  createdAt: string;
}

export const UNDECIDED: DreamWhen = { kind: "undecided", year: null, age: null, childId: null, userId: null, trigger: null };

/**
 * 年齢の「誰か」に選べる人(SPEC §5)。子どもは誕生日を登録している子だけ、利用者は生まれ年を入れた人だけ。
 * 子どもは誕生日があるので「今の年齢」を正確に出せる。利用者は生まれ年だけなので、今年なる年齢で数える。
 */
export interface AgePerson {
  kind: "child" | "user";
  id: string;
  name: string;
  birthYear: number;
  /** 今の年齢(子どもは満年齢、利用者は今年なる年齢)。 */
  currentAge: number;
}

export function personKey(p: Pick<AgePerson, "kind" | "id">): string {
  return `${p.kind}:${p.id}`;
}

export function findPerson(people: readonly AgePerson[], when: Pick<DreamWhen, "childId" | "userId">): AgePerson | undefined {
  if (when.childId) return people.find((p) => p.kind === "child" && p.id === when.childId);
  if (when.userId) return people.find((p) => p.kind === "user" && p.id === when.userId);
  return undefined;
}

/** 並べる目安の年(SPEC §5)。保存せず、表示のたびに計算する。計算できなければ null。 */
export function targetYearOf(when: DreamWhen, people: readonly AgePerson[]): number | null {
  if (when.kind === "year") return when.year;
  if (when.kind === "age" && when.age !== null) {
    const person = findPerson(people, when);
    return person ? person.birthYear + when.age : null;
  }
  return null;
}

/** 「2030年ごろ」「ももちゃんが8歳 → 2028年ごろ」「ボーナスが入ったら」「いつか」。 */
export function whenText(when: DreamWhen, people: readonly AgePerson[]): string {
  switch (when.kind) {
    case "year":
      return `${when.year}年ごろ`;
    case "age": {
      const person = findPerson(people, when);
      if (!person) return `${when.age}歳になったら`;
      return `${person.name}が${when.age}歳 → ${person.birthYear + (when.age ?? 0)}年ごろ`;
    }
    case "trigger":
      return when.trigger ?? "";
    default:
      return "いつか";
  }
}

export function colorOf(dream: Pick<Dream, "color" | "label">): BalloonColor {
  return dream.color ?? LABEL_COLORS[dream.label];
}

export function emojiOf(dream: Pick<Dream, "emoji">): string {
  return dream.emoji || DEFAULT_EMOJI;
}

/**
 * ラベルの表示(SPEC §4)。「自分」は、作った人の呼び名で出す(無いときは「作った人」)。
 * names は、利用者の id → 呼び名(同じ家族のメンバーの yume_user_settings)。
 */
export function labelText(dream: Pick<Dream, "label" | "createdBy">, names: ReadonlyMap<string, string>): string {
  if (dream.label === "self") return names.get(dream.createdBy) || "作った人";
  return LABELS.find((l) => l.value === dream.label)?.name ?? "";
}

// ---------------------------------------------------------------------
// 絞り込み(SPEC §6。空とリストの両方に効く)
// ---------------------------------------------------------------------

export type DreamFilter = "all" | DreamLabel;

export const FILTERS: readonly { value: DreamFilter; name: string }[] = [{ value: "all", name: "すべて" }, ...LABELS];

/** 「自分」は、ログイン中の人が作った「自分」のゆめ(家族のほかの人の「自分」は「すべて」で見る)。 */
export function filterDreams(dreams: readonly Dream[], filter: DreamFilter, me: string): Dream[] {
  if (filter === "all") return [...dreams];
  if (filter === "self") return dreams.filter((d) => d.label === "self" && d.createdBy === me);
  return dreams.filter((d) => d.label === filter);
}

// ---------------------------------------------------------------------
// 時期の区切り(SPEC §6.1)
// ---------------------------------------------------------------------

export type SectionKey = "thisYear" | "nextYear" | "soon" | "later" | "far" | "trigger" | "undecided";

/** 空の帯になる5つの区切り(下から上へ)。 */
export const BAND_KEYS = ["thisYear", "nextYear", "soon", "later", "far"] as const;
export type BandKey = (typeof BAND_KEYS)[number];

const SECTION_TITLES: Record<SectionKey, string> = {
  thisYear: "今年まで",
  nextYear: "来年",
  soon: "2〜5年後",
  later: "6〜10年後",
  far: "それより先",
  trigger: "きっかけ待ち",
  undecided: "未定",
};

export function sectionTitle(key: SectionKey): string {
  return SECTION_TITLES[key];
}

/** 見出しの横に出す年の範囲(例: 「2028〜2031年」)。 */
export function sectionRange(key: SectionKey, currentYear: number): string {
  switch (key) {
    case "thisYear":
      return `〜${currentYear}年`;
    case "nextYear":
      return `${currentYear + 1}年`;
    case "soon":
      return `${currentYear + 2}〜${currentYear + 5}年`;
    case "later":
      return `${currentYear + 6}〜${currentYear + 10}年`;
    case "far":
      return `${currentYear + 11}年〜`;
    default:
      return "";
  }
}

/** 空の帯の目盛り(例: 「〜2026」「2027」「2028〜」)。 */
export function bandScale(key: BandKey, currentYear: number): string {
  switch (key) {
    case "thisYear":
      return `〜${currentYear}`;
    case "nextYear":
      return `${currentYear + 1}`;
    case "soon":
      return `${currentYear + 2}〜`;
    case "later":
      return `${currentYear + 6}〜`;
    default:
      return `${currentYear + 11}〜`;
  }
}

export function bandOf(year: number, currentYear: number): BandKey {
  const diff = year - currentYear;
  if (diff <= 0) return "thisYear";
  if (diff === 1) return "nextYear";
  if (diff <= 5) return "soon";
  if (diff <= 10) return "later";
  return "far";
}

/**
 * どの見出しに入るか。年齢の相手が見られなくなった(誕生日・生まれ年を消したなど)ときは、
 * 目安の年を計算できないので「未定」に入れる。
 */
export function sectionOf(dream: Dream, people: readonly AgePerson[], currentYear: number): SectionKey {
  if (dream.when.kind === "trigger") return "trigger";
  const year = targetYearOf(dream.when, people);
  return year === null ? "undecided" : bandOf(year, currentYear);
}

export interface DreamSection {
  key: SectionKey;
  dreams: Dream[];
}

const SECTION_ORDER: readonly SectionKey[] = [...BAND_KEYS, "trigger", "undecided"];

function newerFirst(a: Dream, b: Dream): number {
  return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
}

/**
 * まだ叶っていないゆめを、時期の区切りの見出しで並べる(SPEC §6.1)。
 * 見出しの中は目安の年の近い順、同じ年は作った順(新しい順)。項目が無い見出しは出さない。
 */
export function groupDreams(dreams: readonly Dream[], people: readonly AgePerson[], currentYear: number): DreamSection[] {
  const buckets = new Map<SectionKey, Dream[]>();
  for (const d of dreams) {
    if (d.fulfilledOn) continue;
    const key = sectionOf(d, people, currentYear);
    buckets.set(key, [...(buckets.get(key) ?? []), d]);
  }
  return SECTION_ORDER.filter((key) => buckets.has(key)).map((key) => ({
    key,
    dreams: (buckets.get(key) ?? []).sort((a, b) => {
      const ya = targetYearOf(a.when, people) ?? 0;
      const yb = targetYearOf(b.when, people) ?? 0;
      return ya - yb || newerFirst(a, b);
    }),
  }));
}

/** 叶ったこと(叶った日の新しい順。同じ日は作った順の新しい順)。 */
export function fulfilledDreams(dreams: readonly Dream[]): Dream[] {
  return dreams
    .filter((d) => d.fulfilledOn)
    .sort((a, b) => ((a.fulfilledOn ?? "") < (b.fulfilledOn ?? "") ? 1 : (a.fulfilledOn ?? "") > (b.fulfilledOn ?? "") ? -1 : newerFirst(a, b)));
}

// ---------------------------------------------------------------------
// 空(SPEC §6.3)
// ---------------------------------------------------------------------

export const MAX_SKY_BALLOONS = 9;
export const MAX_GROUND_BALLOONS = 3;

export interface SkyPlan {
  /** 空に浮かべるゆめと、その帯。 */
  sky: { dream: Dream; band: BandKey }[];
  /** 地面の風船(きっかけ待ち・未定。新しい順)。 */
  ground: Dream[];
  /** 空にも地面にも出せなかった、まだ叶っていないゆめの数。 */
  hidden: number;
  /** 叶った花火に出す数。 */
  fulfilled: number;
}

/**
 * 空に浮かべるのは、目安の年が分かるゆめのうち近い順に最大9個。
 * 地面は、目安の年が分からないゆめ(きっかけ待ち・未定)の新しい順に最大3個。叶ったゆめはどちらにも出さない。
 */
export function planSky(dreams: readonly Dream[], people: readonly AgePerson[], currentYear: number): SkyPlan {
  const active = dreams.filter((d) => !d.fulfilledOn);
  const dated = active
    .map((dream) => ({ dream, year: targetYearOf(dream.when, people) }))
    .filter((x): x is { dream: Dream; year: number } => x.year !== null)
    .sort((a, b) => a.year - b.year || newerFirst(a.dream, b.dream));
  const sky = dated.slice(0, MAX_SKY_BALLOONS).map(({ dream, year }) => ({ dream, band: bandOf(year, currentYear) }));
  const ground = active
    .filter((d) => targetYearOf(d.when, people) === null)
    .sort(newerFirst)
    .slice(0, MAX_GROUND_BALLOONS);
  return {
    sky,
    ground,
    hidden: active.length - sky.length - ground.length,
    fulfilled: dreams.length - active.length,
  };
}

/** 帯の番号。地面は -1、空は下から 0〜4。 */
export type SkyRow = -1 | 0 | 1 | 2 | 3 | 4;

export interface SkySpot {
  /** 左端からの %(風船の真ん中)。 */
  leftPercent: number;
  /** 上へのずれ(px)。同じ帯に入りきらないときだけ、互い違いにずらす。 */
  lift: number;
}

/** 同じ帯で、名札(最大96px)どうしが重ならない間隔(%。スマホ幅 約390px で数える)。 */
const SAME_ROW_GAP = 26;
/** 隣の帯で、上の風船の名札が下の風船の玉に重ならない間隔(%)。 */
const NEXT_ROW_GAP = 19;
const SKY_MIN = 26;
const SKY_MAX = 84;
/** 地面の名前が左端にあるので、地面の風船はそれより右に置く。 */
const GROUND_MIN = 44;
/** 1つだけの帯の置きたい位置(隣の帯と縦一列に並ばないよう、左右に振る)。 */
const PREFERRED = [46, 68, 40, 64, 50] as const;

function preferredLeft(row: SkyRow, index: number, count: number): number {
  if (row === -1) return GROUND_MIN + 2 + index * 20;
  if (count === 1) return PREFERRED[row];
  const step = (SKY_MAX - SKY_MIN) / (count - 1);
  return SKY_MIN + step * index;
}

/**
 * 空と地面の風船の置き場所を決める(SPEC §6.3「同じ帯の中は、左右にずらして重ならないように置く」)。
 * 風船は帯より背が高く、上の帯の名札が下の帯の風船の玉にかかるので、隣の帯どうしも左右に離す。
 * 下の帯から順に、置きたい位置のなるべく近くで、すでに置いた風船と重ならない位置を選ぶ。
 * どうしても入りきらない(同じ帯に多い)ときは、いちばん離れる位置にして、互い違いに上へずらす。
 * 同じ並びなら毎回同じ位置になる(描き直しても動かない)。
 */
export function layoutSky(rows: readonly { id: string; row: SkyRow }[]): Map<string, SkySpot> {
  const counts = new Map<SkyRow, number>();
  for (const r of rows) counts.set(r.row, (counts.get(r.row) ?? 0) + 1);
  const seen = new Map<SkyRow, number>();
  const placed: { row: SkyRow; left: number; lift: number }[] = [];
  const spots = new Map<string, SkySpot>();

  for (const { id, row } of [...rows].sort((a, b) => a.row - b.row)) {
    const index = seen.get(row) ?? 0;
    seen.set(row, index + 1);
    const want = preferredLeft(row, index, counts.get(row) ?? 1);
    const min = row === -1 ? GROUND_MIN : SKY_MIN;

    let best = want;
    let bestFits = false;
    let bestScore = -Infinity;
    for (let left = min; left <= SKY_MAX; left++) {
      let score = Infinity;
      for (const p of placed) {
        const gap = p.row === row ? SAME_ROW_GAP : Math.abs(p.row - row) === 1 ? NEXT_ROW_GAP : 0;
        if (gap > 0) score = Math.min(score, Math.abs(left - p.left) - gap);
      }
      const fits = score >= 0;
      const better = fits
        ? !bestFits || Math.abs(left - want) < Math.abs(best - want)
        : !bestFits && score > bestScore;
      if (better) {
        best = left;
        bestFits = fits;
        bestScore = score;
      }
    }
    const crowded = placed.some((p) => p.row === row && p.lift === 0 && Math.abs(p.left - best) < SAME_ROW_GAP);
    const lift = !bestFits && crowded ? 14 : 0;
    placed.push({ row, left: best, lift });
    spots.set(id, { leftPercent: best, lift });
  }
  return spots;
}

// ---------------------------------------------------------------------
// 足す画面の選択肢
// ---------------------------------------------------------------------

/** 「年」の選択肢(今年〜60年先)。今の値が範囲の外なら、それも入れる(昔に足したゆめを直すとき、値が消えないように)。 */
export function yearOptions(currentYear: number, current: number | null): number[] {
  const years: number[] = [];
  for (let y = currentYear; y <= currentYear + YEAR_RANGE; y++) years.push(y);
  if (current !== null && !years.includes(current)) years.push(current);
  return years.sort((a, b) => a - b);
}

/** 「年齢」の選択肢(今の年齢の次〜100歳)。今の値が範囲の外なら、それも入れる。 */
export function ageOptions(person: Pick<AgePerson, "currentAge"> | undefined, current: number | null): number[] {
  const from = Math.min(Math.max(0, (person?.currentAge ?? -1) + 1), MAX_TARGET_AGE);
  const ages: number[] = [];
  for (let a = from; a <= MAX_TARGET_AGE; a++) ages.push(a);
  if (current !== null && !ages.includes(current)) ages.push(current);
  return ages.sort((a, b) => a - b);
}

/** 叶った日("YYYY-MM-DD")を「2026年8月10日に叶った」の形にする。 */
export function fulfilledText(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${y}年${m}月${d}日に叶った`;
}
