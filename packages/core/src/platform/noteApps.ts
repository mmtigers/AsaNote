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

// 同じアカウント(共有の Supabase のログイン)・同じ家族グループで使えるノート。
// おやノートは別の Supabase のプロジェクトで、ログインも家族も別なので除く。
// 画面の説明文で、ノートの名前を手で並べず、ここから作る(#534・#513。ノートを足しても説明が古くならないように)。
const SEPARATE_ACCOUNT_APPS: readonly NoteAppId[] = ["oya"];

/** 同じアカウントで使えるノート(noteApps の順)。 */
export function sharedAccountApps(): NoteApp[] {
  return noteApps.filter((a) => !SEPARATE_ACCOUNT_APPS.includes(a.id));
}

/** 「〇〇ノート」の「ノート」を外した短い名前(「あさ」「お酒」)。括弧の中に並べるときに使う。 */
export function shortNoteTitle(app: Pick<NoteApp, "title">): string {
  return app.title.replace(/ノート$/, "");
}

/**
 * 同じアカウントで使える、ほかのノートの名前(current を除く)。
 * short を true にすると「ノート」を外す(「あさ・よる・かざる」のように括弧の中に並べる用)。
 */
export function otherSharedNoteTitles(current: NoteAppId, { short = false }: { short?: boolean } = {}): string[] {
  return sharedAccountApps()
    .filter((a) => a.id !== current)
    .map((a) => (short ? shortNoteTitle(a) : a.title));
}

/** 退会で消える全ノートの名前。いま開いているノートを先頭にする(#513)。 */
export function notesDeletedWithAccount(current: NoteAppId): string[] {
  const all = sharedAccountApps();
  const self = all.find((a) => a.id === current);
  return [...(self ? [self.title] : []), ...all.filter((a) => a.id !== current).map((a) => a.title)];
}
