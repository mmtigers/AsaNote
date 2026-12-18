// 「ほかのノート」から、選んだノートをまとめてホーム画面に入れる流れ(Android の Chrome 向け)。
//
// ブラウザは、別オリジンのアプリを自動では入れられない(インストールのダイアログは、そのオリジンのページが、
// ユーザーの操作で出す)。そこで、選んだノートを 1 つずつ順番に開き、開いた先(InstallBridge)で
// 「入れる」を 1 回押してもらい、押したら次のノートへ進む。最後は、始めたノートの設定へ戻る。
//
// 途中の状態は URL の query にだけ持つ(どのオリジンも、端末内のデータを共有できないため)。
//   install=1 / back=<始めたノート> / queue=<残り> / done=<入れた> / skip=<飛ばした> / entry=1(入口のページから始めた)
// 行き先の URL は、必ずこのファイルの一覧(noteApps)から組み立てる。query で渡された値は ID としてだけ読み、
// 一覧にない値は捨てる(任意の URL へ飛ばされない)。
import { noteApps, type NoteApp, type NoteAppId } from "./noteApps";

/** まとめてインストールの対象外(別 DB・別アカウントの、家族向けではないノート)。 */
export const INSTALL_EXCLUDED: readonly NoteAppId[] = ["oya"];

export type InstallableApp = NoteApp & { url: string };

export function installableApps(): InstallableApp[] {
  return noteApps.filter((a): a is InstallableApp => a.url !== null && !INSTALL_EXCLUDED.includes(a.id));
}

// 終わったあとに戻る画面。かでんノートだけ、「ほかのノート」が設定の画面の中にある。
const BACK_PATH: Partial<Record<NoteAppId, string>> = { kaden: "/settings" };
const DEFAULT_BACK_PATH = "/settings/apps";
// 入口のページ(未ログインの人向け。`InstallEntry`)から始めたときの、戻り先。このページを持つノートだけが `entry` で始められる。
export const INSTALL_ENTRY_PATH = "/install";

export interface InstallProgress {
  /** このあとに入れるノート(いま開いているノートは含まない)。 */
  queue: NoteAppId[];
  /** 始めたノート。終わったら、ここへ戻る。 */
  back: NoteAppId;
  done: NoteAppId[];
  skipped: NoteAppId[];
  /** 入口のページから始めた(終わったら、設定ではなく入口のページへ戻る)。 */
  entry: boolean;
}

export interface InstallResult {
  done: NoteAppId[];
  skipped: NoteAppId[];
}

function findInstallable(id: string | null): InstallableApp | null {
  if (!id) return null;
  return installableApps().find((a) => a.id === id) ?? null;
}

function parseIds(value: string | null): NoteAppId[] {
  if (!value) return [];
  const seen = new Set<NoteAppId>();
  for (const part of value.split(",")) {
    const app = findInstallable(part);
    if (app) seen.add(app.id);
  }
  return [...seen];
}

/** location.search から、インストールの途中の状態を読む。インストールの流れでなければ null。 */
export function parseInstallParams(search: string): InstallProgress | null {
  const params = new URLSearchParams(search);
  if (params.get("install") !== "1") return null;
  const back = findInstallable(params.get("back"));
  if (!back) return null;
  return {
    queue: parseIds(params.get("queue")),
    back: back.id,
    done: parseIds(params.get("done")),
    skipped: parseIds(params.get("skip")),
    entry: params.get("entry") === "1",
  };
}

function buildStepUrl(target: InstallableApp, progress: InstallProgress): string {
  const params = new URLSearchParams({ install: "1", back: progress.back });
  if (progress.queue.length > 0) params.set("queue", progress.queue.join(","));
  if (progress.done.length > 0) params.set("done", progress.done.join(","));
  if (progress.skipped.length > 0) params.set("skip", progress.skipped.join(","));
  if (progress.entry) params.set("entry", "1");
  return `${target.url}/?${params.toString()}`;
}

/** 選んだノートの最初の 1 つを開く URL。一覧の順に並べ替える。対象がなければ null。 */
export function startInstallUrl(selected: readonly NoteAppId[], back: NoteAppId, entry = false): string | null {
  const wanted = new Set(selected);
  const ordered = installableApps().filter((a) => wanted.has(a.id));
  const [first, ...rest] = ordered;
  if (!first) return null;
  return buildStepUrl(first, { queue: rest.map((a) => a.id), back, done: [], skipped: [], entry });
}

/**
 * いま開いているノートの結果(入れた/飛ばした)を足して、次に開く URL を返す。
 * 残りがなければ、始めたノートの設定へ戻る URL(結果つき)。始めたノートが一覧にないときは null。
 */
export function nextInstallUrl(progress: InstallProgress, current: NoteAppId, result: "done" | "skip"): string | null {
  const done = result === "done" ? [...progress.done, current] : progress.done;
  const skipped = result === "skip" ? [...progress.skipped, current] : progress.skipped;
  const [next, ...rest] = progress.queue;
  const nextApp = findInstallable(next ?? null);
  if (nextApp) return buildStepUrl(nextApp, { queue: rest, back: progress.back, done, skipped, entry: progress.entry });

  const back = findInstallable(progress.back);
  if (!back) return null;
  const params = new URLSearchParams();
  if (done.length > 0) params.set("installDone", done.join(","));
  if (skipped.length > 0) params.set("installSkip", skipped.join(","));
  const query = params.toString();
  const path = progress.entry ? INSTALL_ENTRY_PATH : (BACK_PATH[back.id] ?? DEFAULT_BACK_PATH);
  return `${back.url}${path}${query ? `?${query}` : ""}`;
}

/** 戻ってきた「ほかのノート」の画面で、結果を読む。インストールの流れから戻ったのでなければ null。 */
export function parseInstallResult(search: string): InstallResult | null {
  const params = new URLSearchParams(search);
  if (!params.has("installDone") && !params.has("installSkip")) return null;
  return { done: parseIds(params.get("installDone")), skipped: parseIds(params.get("installSkip")) };
}

/** 結果の query を URL から消す(履歴は増やさない)。 */
export function clearInstallResultFromUrl(): void {
  const params = new URLSearchParams(window.location.search);
  if (!params.has("installDone") && !params.has("installSkip")) return;
  params.delete("installDone");
  params.delete("installSkip");
  const query = params.toString();
  window.history.replaceState(window.history.state, "", window.location.pathname + (query ? `?${query}` : "") + window.location.hash);
}

/** iPhone・iPad は、インストールのダイアログを出せない(共有メニューから手で追加する)ので、まとめては入れられない。 */
export function isIosDevice(userAgent: string, maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  // iPadOS は Mac を名乗るので、タッチの数で見分ける。
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}
