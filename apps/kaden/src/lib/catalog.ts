// 家電カタログ・できごと・ひとこと(docs/SPEC.md §4.1・§8)。docs/mock.html の CATALOG / INC / SAY を型付きで移したもの。
// 文面を変えるときは、画面の言葉(SPEC §3)に合わせる。会社の言葉は、社員証・うらメニューでだけ使う。

export type Room = "kitchen" | "living" | "bath" | "bedroom" | "net";
export type Usage = "low" | "normal" | "high";
export type Shape = "tall" | "wide" | "round" | "sq";
export type Mood = "proud" | "busy" | "happy" | "sleepy" | "off" | "sad" | "sick" | "clean";
export type BadgeKind = "kaikin" | "zangyo" | "futsu" | "hima" | "yasumi" | "yukyu" | "nyuin";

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

export type IncidentKey =
  | "door"
  | "aircon"
  | "shake"
  | "dish"
  | "robot"
  | "rice"
  | "egg"
  | "vac"
  | "tv"
  | "remote"
  | "sofa"
  | "router"
  | "kotatsu";

export interface Tattle {
  /** 記録の種類のキー(保存されるので変えない)。 */
  k: string;
  /** 画面に出る言葉。 */
  l: string;
  /** この記録から起きるできごと。無ければ起きない。 */
  inc?: IncidentKey;
  /** 「いいところ」なら true、「ちょっと困った」なら false。 */
  good: boolean;
}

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
  tattles: readonly Tattle[];
  say?: Partial<Record<BadgeKind, string>>;
}

const t = (k: string, l: string, inc?: IncidentKey): Tattle => ({ k, l, inc, good: false });
const g = (k: string, l: string): Tattle => ({ k, l, good: true });
const c = (k: string, label: string, every: number): CareTask => ({ k, label, every });

export const CATALOG = {
  fridge: {
    name: "冷蔵庫", role: "食材の見張り番", room: "kitchen", alwaysOn: true, color: "#8FDCCF", shape: "tall",
    care: [c("pack", "パッキンと庫内のふき掃除", 90)],
    tattles: [t("fridge_door", "開けっぱなしだった", "door"), t("fridge_frost", "霜がすごい"), g("fridge_good", "作り置きが長持ち")],
    say: { kaikin: "きょうも、しっかり冷やしてるよ" },
  },
  aircon: {
    name: "エアコン", role: "暑さ寒さ担当", room: "living", base: 1, season: [6, 6, 2, 0.5, 1, 3, 8, 8, 5, 1, 2, 6], pp: 0.1, extra: 3,
    color: "#9CCFF7", shape: "wide",
    care: [c("filter", "フィルターのお掃除", 30)],
    tattles: [t("ac_weak", "効きが悪い", "aircon"), t("ac_smell", "においがする"), g("ac_good", "快適だった")],
    say: { zangyo: "寒い日が続いて大いそがし" },
  },
  washer: {
    name: "洗濯機", role: "洗いもの全部担当", room: "bath", base: 1, pp: 0.25, extra: 1, chore: { label: "洗い・すすぎ", factor: 1 },
    color: "#AFC0FF", shape: "round",
    care: [c("tub", "洗濯槽のお掃除", 30)],
    tattles: [t("wa_shake", "ガタガタ揺れた", "shake"), t("wa_err", "エラーで止まった"), g("wa_good", "大量の洗濯をやり切った")],
    say: { zangyo: "洗濯物の山と、たたかい中" },
  },
  dishwasher: {
    name: "食洗機", role: "お皿洗い担当", room: "kitchen", base: 2, pp: 0.2, extra: 2, chore: { label: "お皿洗い", factor: 0.35 },
    color: "#FFDB80", shape: "sq",
    care: [c("filter", "残さいフィルターのお掃除", 7)],
    tattles: [t("dw_dirty", "汚れが残っていた", "dish"), g("dw_good", "ピカピカだった")],
  },
  robot: {
    name: "ロボット掃除機", role: "床の見回り", room: "living", base: 1, pp: 0.05, extra: 1, chore: { label: "床そうじ", factor: 0.4 },
    color: "#FFB096", shape: "round",
    care: [c("brush", "ブラシとゴミ捨て", 7)],
    tattles: [t("rb_stuck", "動けなくなっていた", "robot"), t("rb_sock", "靴下を吸った"), g("rb_good", "床がきれい")],
  },
  rice: {
    name: "炊飯器", role: "ごはん担当", room: "kitchen", base: 1.5, pp: 0.15, extra: 1, chore: { label: "ごはん炊き", factor: 0.33 },
    color: "#F6DDB2", shape: "round",
    care: [c("lid", "内ぶたを洗う", 7)],
    tattles: [t("rc_forgot", "予約を忘れていた", "rice"), t("rc_dry", "カピカピだった"), g("rc_good", "ふっくら炊けた")],
    say: { futsu: "きょうも、ふっくら炊けたよ" },
  },
  microwave: {
    name: "電子レンジ", role: "あたため係", room: "kitchen", base: 0.33, pp: 0.25, extra: 0.25, chore: { label: "温め・解凍", factor: 1 },
    color: "#FFC07A", shape: "wide",
    care: [c("inner", "庫内のふき掃除", 14)],
    tattles: [t("mw_egg", "卵が爆発した", "egg"), t("mw_uneven", "温めムラがあった"), g("mw_good", "時短になった")],
  },
  vacuum: {
    name: "掃除機", role: "床の見回り", room: "living", base: 0.25, pp: 0.1, extra: 0.5, chore: { label: "掃除機がけ", factor: 0.5 },
    color: "#B6E4A0", shape: "tall",
    care: [c("filter", "フィルターのお掃除", 30)],
    tattles: [t("vc_cord", "コードが絡まった", "vac"), g("vc_good", "床ピカピカ")],
    say: { hima: "ロボットくんに出番をとられた…" },
  },
  tv: {
    name: "テレビ", role: "家族のたのしみ担当", room: "living", base: 3, pp: 0.15, extra: 2, color: "#FFA2B2", shape: "wide",
    care: [c("dust", "画面と裏のほこり取り", 30)],
    tattles: [t("tv_long", "つけっぱなしだった", "tv"), t("tv_remote", "リモコンが行方不明", "remote"), g("tv_good", "家族で見た")],
  },
  sofa: {
    name: "ソファ", role: "ひと休み担当", room: "living", base: 3, pp: 0.2, extra: 2, color: "#E8ADDA", shape: "wide",
    care: [c("cushion", "クッションのお手入れ", 30)],
    tattles: [t("sf_sleep", "寝落ちの温床になった", "sofa"), g("sf_good", "家族が集まった")],
    say: { futsu: "いつでも座ってね" },
  },
  router: {
    name: "Wi-Fiルーター", role: "ネットの見張り番", room: "net", alwaysOn: true, color: "#C3B4F5", shape: "wide",
    care: [c("reboot", "ほこり取りと再起動", 90)],
    tattles: [t("rt_down", "ネットが切れた", "router"), g("rt_good", "オンライン授業を守った")],
    say: { kaikin: "ネットはまかせて" },
  },
  fan: {
    name: "扇風機", role: "夏のおてつだい", room: "living", base: 1, season: [0, 0, 0, 0, 0.3, 2, 5, 5, 3, 0, 0, 0], seasonal: true, extra: 2,
    color: "#A4E6F3", shape: "round",
    care: [c("blade", "羽根のお掃除", 30)],
    tattles: [t("fn_noise", "カタカタうるさい"), g("fn_good", "涼しかった")],
    say: { yasumi: "また夏にね" },
  },
  kotatsu: {
    name: "こたつ", role: "冬のおてつだい", room: "living", base: 1, season: [5, 5, 2, 0, 0, 0, 0, 0, 0, 0, 2, 4], seasonal: true, pp: 0.1, extra: 2,
    color: "#F8AC7E", shape: "sq",
    care: [c("futon", "こたつ布団を干す", 30)],
    tattles: [t("kt_trap", "出られない人がいる", "kotatsu"), g("kt_good", "あったかかった")],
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
  yukyu: ["旅行中はゆっくり休むね"],
  nyuin: ["修理中。すぐ戻るね"],
};

export const MOOD: Record<BadgeKind, Mood> = {
  kaikin: "proud",
  zangyo: "busy",
  futsu: "happy",
  hima: "sleepy",
  yasumi: "off",
  yukyu: "off",
  nyuin: "sick",
};

/** できごとの選択肢。保存されるのは番号(0〜3)なので、並びを変えない。 */
export const OPTIONS = ["許す", "注意する", "ボーナスなし", "家族にも注意する"] as const;
export type Pick = 0 | 1 | 2 | 3;
export const PICK_MOOD: Record<Pick, Mood> = { 0: "happy", 1: "happy", 2: "sad", 3: "proud" };

export interface IncidentTemplate {
  title: string;
  /** {n} に家電の名前(〇〇さん)が入る。 */
  body: string;
  /** 選択肢ごとの後日談(OPTIONS と同じ並び)。 */
  after: readonly [string, string, string, string];
}

export const INCIDENTS: Record<IncidentKey, IncidentTemplate> = {
  door: { title: "また開けっぱなし", body: "{n}の扉が、また開いたままでした。本人は「ピーピー鳴らして知らせたよ」と言っています。", after: ["何事もなかったように冷やし続けた。翌朝、霜が少しだけ増えていた。", "扉が開くたびに、いつもより大きな音で知らせるようになった。", "今月のボーナスはなし。だまって冷やしているけれど、氷ができるのが少し遅い。", "家族に「冷蔵庫は閉めよう」の回覧が回った。ひんやりしたお礼が届いた。"] },
  aircon: { title: "効いてない疑惑", body: "{n}の効きが悪いという声が。本人は「フィルターが詰まって息苦しい」と訴えています。", after: ["だまって風を送り続けている。", "設定温度を守るよう、少しだけ気合いを入れた。", "ボーナスなし。風が心なしか冷たい。", "「フィルター掃除は家族の仕事」と回覧が回った。深呼吸してうれしそう。"] },
  shake: { title: "ガタガタ大さわぎ", body: "{n}が脱水中に大きく揺れて、まわりの家電がびっくり。入れすぎが原因かも。", after: ["きょうも揺れながら働いている。", "揺れを半分にすると約束した。", "ボーナスなし。回転がしょんぼり。", "「詰めこみすぎない」と回覧が回った。揺れが少しおさまった。"] },
  dish: { title: "お皿に汚れのこり", body: "{n}が洗ったお皿に、ごはん粒が残っていました。本人は「軽く流してくれたら…」と小声で。", after: ["次の洗いに集中している。", "すすぎを1回ふやすと約束した。", "ボーナスなし。乾燥が少し短くなった。", "「軽く流してから入れる」と回覧が回った。うれしそうに水をふいた。"] },
  robot: { title: "迷子で動けない", body: "{n}がソファの下で動けなくなっていました。床のおもちゃが原因のようです。", after: ["充電台に戻って、何も言わずに眠った。", "段差に気をつけると約束した。", "ボーナスなし。ブラシが少ししおれている。", "「床にものを置かない」と回覧が回った。軽やかに走り出した。"] },
  rice: { title: "ごはん炊けてない", body: "夕飯の時間なのに、{n}の中は生のお米のまま。予約ボタンが押されていなかったみたい。", after: ["「次はだいじょうぶ」と保温ランプを光らせた。", "予約完了の音を少し大きくした。", "ボーナスなし。理不尽さにたえている。", "人間のうっかりとして処理された。ほっとしている。"] },
  egg: { title: "卵ばくはつ", body: "{n}の中で卵がばくはつ。庫内は大さわぎです。本人は「殻ごと入れられた」と主張しています。", after: ["だまって庫内の汚れにたえている。", "卵を見ると身がまえるようになった。", "ボーナスなし。ターンテーブルの回りが重い。", "「卵はレンジで温めない」と回覧が回った。安心してチンと鳴った。"] },
  vac: { title: "コードぐるぐる", body: "{n}のコードが家具にからまって、そうじがストップしました。", after: ["自分でほどけるのを待っている。", "コードを短めに出すよう気をつける。", "ボーナスなし。吸いこみが弱々しい。", "「使い終わったらコードを巻く」と回覧が回った。すっきり。"] },
  tv: { title: "チャンネルひとりじめ", body: "誰も見ていないのに、{n}がつけっぱなし。ソファも共犯かも。", after: ["きょうも元気に映っている。", "見る時間を決めると約束した。", "ボーナスなし。画面が少し暗い気がする。", "「見ないときは消す」と回覧が回った。少しほっとしている。"] },
  remote: { title: "リモコン行方不明", body: "{n}の相棒（リモコン）が、またいなくなりました。最後に見たのはソファのあたり。", after: ["翌日、クッションのあいだから見つかった。", "リモコンの置き場所を決めた。", "ボーナスなし。電池切れを疑っている。", "「リモコンは定位置に」と回覧が回った。無事に戻ってきた。"] },
  sofa: { title: "寝落ちの温床", body: "{n}の上で、家族の寝落ちが続いています。本人は「座り心地がよすぎるだけ」。", after: ["きょうもふかふか。", "少しだけ固めになることを検討中。", "ボーナスなし。クッションがへこんだ。", "「眠いときはベッドへ」と回覧が回った。誇らしげ。"] },
  router: { title: "ネットが止まった", body: "{n}の調子が悪く、家じゅうのネットがストップ。みんなのしごとが止まりました。", after: ["再起動して、何事もなかった顔をしている。", "やり直し（再起動）をして反省した。", "ボーナスなし。ランプが弱々しく点滅している。", "「ルーターのまわりにものを置かない」と回覧が回った。電波がよく届くようになった。"] },
  kotatsu: { title: "こたつから出られない", body: "{n}に入った家族が、1時間以上出てこられなくなっています。", after: ["きょうも家族をとりこにしている。", "温度を一段下げた。", "ボーナスなし。「わたしのせいじゃない」と主張している。", "「こたつで寝ない」と回覧が回った。ぬくぬくしている。"] },
};

export function isIncidentKey(value: unknown): value is IncidentKey {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(INCIDENTS, value);
}
