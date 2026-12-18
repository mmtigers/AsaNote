// 家電カタログ・できごと・ひとこと(docs/SPEC.md §4.1・§8)。docs/mock.html の CATALOG / INC / SAY を型付きで移したもの。
// 文面を変えるときは、画面の言葉(SPEC §3)に合わせる。会社の言葉は、社員証・うらメニューでだけ使う。

export type Room = "kitchen" | "living" | "bath" | "bedroom" | "net";
export type Usage = "low" | "normal" | "high";
export type Shape = "tall" | "wide" | "round" | "sq";
export type Mood = "proud" | "busy" | "happy" | "sleepy" | "off" | "sad" | "sick" | "clean";
export type BadgeKind = "kaikin" | "zangyo" | "futsu" | "hima" | "yasumi" | "nyuin";

export const ROOMS: Record<Room, string> = {
  kitchen: "キッチン",
  living: "リビング",
  bath: "お風呂・洗面",
  bedroom: "寝室",
  net: "ネットまわり",
};

// 裏の言葉(社員証・組織図だけで使う)。
export const DEPT: Record<Room, string> = {
  kitchen: "キッチン部",
  living: "リビング部",
  bath: "お風呂・洗面部",
  bedroom: "寝室部",
  net: "ネット係",
};

export const USAGE: Record<Usage, { label: string; factor: number }> = {
  low: { label: "少なめ", factor: 0.6 },
  normal: { label: "ふつう", factor: 1 },
  high: { label: "多め", factor: 1.5 },
};

export interface CareTask {
  k: string;
  label: string;
  /** 目安の間隔(日)。 */
  every: number;
}

export interface Appliance {
  name: string;
  role: string;
  room: Room;
  /** 24時間動く(冷蔵庫・ルーター)。 */
  alwaysOn?: boolean;
  /** 1日の目安時間(ふつうの使い方・4人家族)。 */
  base?: number;
  /** 月ごとの季節係数(1月〜12月)。無ければ1年中1。 */
  season?: readonly number[];
  /** 季節家電(係数0の月は「季節おやすみ」)。 */
  seasonal?: boolean;
  /** 家族1人ごとの増え方。 */
  pp?: number;
  /** 「がんばった」1回で足す時間。 */
  extra?: number;
  /** 代わりにやってくれる家事と、はたらき時間に掛ける係数。 */
  chore?: { label: string; factor: number };
  color: string;
  shape: Shape;
  care: readonly CareTask[];
  say?: Partial<Record<BadgeKind, string>>;
}

const c = (k: string, label: string, every: number): CareTask => ({ k, label, every });

export const CATALOG = {
  fridge: {
    name: "冷蔵庫", role: "食材の見張り番", room: "kitchen", alwaysOn: true, color: "#8FDCCF", shape: "tall",
    care: [c("pack", "パッキンと庫内のふき掃除", 90)],
    say: { kaikin: "きょうも、しっかり冷やしてるよ" },
  },
  aircon: {
    name: "エアコン", role: "暑さ寒さ担当", room: "living", base: 1, season: [6, 6, 2, 0.5, 1, 3, 8, 8, 5, 1, 2, 6], pp: 0.1, extra: 3,
    color: "#9CCFF7", shape: "wide",
    care: [c("filter", "フィルターのお掃除", 30)],
    say: { zangyo: "寒い日が続いて大いそがし" },
  },
  washer: {
    name: "洗濯機", role: "洗いもの全部担当", room: "bath", base: 1, pp: 0.25, extra: 1, chore: { label: "洗い・すすぎ", factor: 1 },
    color: "#AFC0FF", shape: "round",
    care: [c("tub", "洗濯槽のお掃除", 30)],
    say: { zangyo: "洗濯物の山と、たたかい中" },
  },
  dishwasher: {
    name: "食洗機", role: "お皿洗い担当", room: "kitchen", base: 2, pp: 0.2, extra: 2, chore: { label: "お皿洗い", factor: 0.35 },
    color: "#FFDB80", shape: "sq",
    care: [c("filter", "残さいフィルターのお掃除", 7)],
  },
  robot: {
    name: "ロボット掃除機", role: "床の見回り", room: "living", base: 1, pp: 0.05, extra: 1, chore: { label: "床そうじ", factor: 0.4 },
    color: "#FFB096", shape: "round",
    care: [c("brush", "ブラシとゴミ捨て", 7)],
  },
  rice: {
    name: "炊飯器", role: "ごはん担当", room: "kitchen", base: 1.5, pp: 0.15, extra: 1, chore: { label: "ごはん炊き", factor: 0.33 },
    color: "#F6DDB2", shape: "round",
    care: [c("lid", "内ぶたを洗う", 7)],
    say: { futsu: "きょうも、ふっくら炊けたよ" },
  },
  microwave: {
    name: "電子レンジ", role: "あたため係", room: "kitchen", base: 0.33, pp: 0.25, extra: 0.25, chore: { label: "温め・解凍", factor: 1 },
    color: "#FFC07A", shape: "wide",
    care: [c("inner", "庫内のふき掃除", 14)],
  },
  vacuum: {
    name: "掃除機", role: "床の見回り", room: "living", base: 0.25, pp: 0.1, extra: 0.5, chore: { label: "掃除機がけ", factor: 0.5 },
    color: "#B6E4A0", shape: "tall",
    care: [c("filter", "フィルターのお掃除", 30)],
    say: { hima: "ロボットくんに出番をとられた…" },
  },
  tv: {
    name: "テレビ", role: "家族のたのしみ担当", room: "living", base: 3, pp: 0.15, extra: 2, color: "#FFA2B2", shape: "wide",
    care: [c("dust", "画面と裏のほこり取り", 30)],
  },
  sofa: {
    name: "ソファ", role: "ひと休み担当", room: "living", base: 3, pp: 0.2, extra: 2, color: "#E8ADDA", shape: "wide",
    care: [c("cushion", "クッションのお手入れ", 30)],
    say: { futsu: "いつでも座ってね" },
  },
  router: {
    name: "Wi-Fiルーター", role: "ネットの見張り番", room: "net", alwaysOn: true, color: "#C3B4F5", shape: "wide",
    care: [c("reboot", "ほこり取りと再起動", 90)],
    say: { kaikin: "ネットはまかせて" },
  },
  fan: {
    name: "扇風機", role: "夏のおてつだい", room: "living", base: 1, season: [0, 0, 0, 0, 0.3, 2, 5, 5, 3, 0, 0, 0], seasonal: true, extra: 2,
    color: "#A4E6F3", shape: "round",
    care: [c("blade", "羽根のお掃除", 30)],
    say: { yasumi: "また夏にね" },
  },
  kotatsu: {
    name: "こたつ", role: "冬のおてつだい", room: "living", base: 1, season: [5, 5, 2, 0, 0, 0, 0, 0, 0, 0, 2, 4], seasonal: true, pp: 0.1, extra: 2,
    color: "#F8AC7E", shape: "sq",
    care: [c("futon", "こたつ布団を干す", 30)],
    say: { futsu: "冬はわたしの出番" },
  },
} as const satisfies Record<string, Appliance>;

export type CatalogKey = keyof typeof CATALOG;
export const CATALOG_KEYS = Object.keys(CATALOG) as CatalogKey[];

export function appliance(key: CatalogKey): Appliance {
  return CATALOG[key];
}

export function isCatalogKey(value: unknown): value is CatalogKey {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(CATALOG, value);
}

export const SAY: Record<BadgeKind, readonly string[]> = {
  kaikin: ["24時間、休まずがんばってるよ", "今月も、毎日おしごと中", "夜中もちゃんと起きてるよ"],
  zangyo: ["ちょっとがんばりすぎかも", "きょうも大いそがし", "汗をかきながら、がんばってる"],
  futsu: ["きょうもいい調子", "いつもどおり、まかせて", "ふつうがいちばん"],
  hima: ["最近、出番が少ないなあ", "呼んでくれたらがんばるよ", "ひまで眠くなってきた"],
  yasumi: ["押し入れでおやすみ中", "次の季節まで充電中"],
  nyuin: ["こわれちゃった。なおしてね"],
};

export const MOOD: Record<BadgeKind, Mood> = {
  kaikin: "proud",
  zangyo: "busy",
  futsu: "happy",
  hima: "sleepy",
  yasumi: "off",
  nyuin: "sick",
};

/** できごとの種類。保存されるのは key なので変えない(supabase/schema.sql の check と同じ)。 */
export type EventKind = "bought" | "care" | "broke" | "repaired" | "disposed";

export const EVENT_KINDS: Record<EventKind, { label: string; icon: string; /** 画面の色の名前(globals.css の .k-<tone>) */ tone: "buy" | "care" | "broke" | "fix" | "bye" }> = {
  bought: { label: "買った", icon: "🛒", tone: "buy" },
  care: { label: "お手入れした", icon: "🧽", tone: "care" },
  broke: { label: "こわれた", icon: "💥", tone: "broke" },
  repaired: { label: "なおした", icon: "🔧", tone: "fix" },
  disposed: { label: "手放した", icon: "👋", tone: "bye" },
};

export const EVENT_KIND_ORDER: readonly EventKind[] = ["bought", "care", "broke", "repaired", "disposed"];

export function isEventKind(value: unknown): value is EventKind {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(EVENT_KINDS, value);
}
