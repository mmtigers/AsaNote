// ノートシリーズの一覧(設定の「ほかのノート」に出す)。
// url が null のものは、まだ本番URLが決まっていない(公開前)ので「更新予定」と表示する。
// 公開したら url を入れるだけで、全アプリの一覧でリンクになる。URL の正は docs/MONOREPO.md の表。
export type NoteAppId = "asa" | "yoru" | "oya" | "sakuhin" | "yume" | "kaden" | "gohan" | "ie" | "osake" | "eiga" | "tabi";

export interface NoteApp {
  id: NoteAppId;
  icon: string;
  title: string;
  description: string;
  url: string | null;
}

export const noteApps: readonly NoteApp[] = [
  { id: "asa", icon: "🌅", title: "あさノート", description: "朝の準備とお出かけ", url: "https://asa-note.vercel.app" },
  { id: "yoru", icon: "🌙", title: "よるノート", description: "夜のふりかえり", url: "https://yorunote-mm.vercel.app" },
  { id: "oya", icon: "👪", title: "おやノート", description: "親のこと", url: "https://oya-note-mm.vercel.app" },
  { id: "sakuhin", icon: "🖼️", title: "かざるノート", description: "我が家の美術館", url: "https://sakuhin-note.vercel.app" },
  { id: "yume", icon: "🌈", title: "ゆめノート", description: "いつかやりたいこと", url: "https://yume-note-mm.vercel.app" },
  { id: "kaden", icon: "🔌", title: "かでんノート", description: "うちの家電の毎日", url: "https://kaden-note.vercel.app" },
  { id: "gohan", icon: "🍚", title: "ごはんノート", description: "わが家の味を育てる", url: "https://gohan-note-seven.vercel.app" },
  { id: "ie", icon: "🏠", title: "いえノート", description: "毎年の段取り帳", url: "https://ie-note.vercel.app" },
  { id: "osake", icon: "🍶", title: "お酒ノート", description: "飲んだお酒と、好みの地図", url: "https://osake-note-mm.vercel.app" },
  { id: "eiga", icon: "🎬", title: "えいがノート", description: "観たい映画と、観た映画", url: "https://eiga-note-mm.vercel.app" },
  { id: "tabi", icon: "🧳", title: "たびノート", description: "うちのスタンプ帳", url: "https://tabi-note-two.vercel.app" },
] as const;
