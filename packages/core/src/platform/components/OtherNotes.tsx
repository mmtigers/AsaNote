"use client";

import Link from "next/link";
import { useEffect, useState, type MouseEvent } from "react";
import { useAuth } from "../auth";
import { withSessionHandoff } from "../handoffLink";
import { clearInstallResultFromUrl, INSTALL_EXCLUDED, isIosDevice, parseInstallResult, startInstallUrl, type InstallResult } from "../installFlow";
import { noteApps, type NoteAppId } from "../noteApps";
import { HANDOFF_EXCLUDED } from "../sessionHandoff";

const cardClass = "flex h-full flex-col gap-1 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm";

// 「ほかのノート」の一覧(ノートシリーズ共通)。ほかのノートは新しいタブで開く。
// 自分自身は「いま開いているノート」と表示してリンクにしない。URL 未定のものは「更新予定」。
// ログイン中は、開いた先でもログイン済みになるよう、ログインの情報を引き継ぐ(sessionHandoff.ts)。
// 「まとめてインストール」を押すと、選んだノートをホーム画面に順番に入れていく(installFlow.ts。Android の Chrome 向け)。
export function OtherNotes({ current }: { current: NoteAppId }) {
  const { session } = useAuth();
  const signedIn = session !== null;
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<NoteAppId>>(new Set());
  const [starting, setStarting] = useState(false);
  const [result, setResult] = useState<InstallResult | null>(null);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- URL・端末の種類はブラウザでしか分からない(SSR と水和の不一致を避ける)
    setResult(parseInstallResult(window.location.search));
    clearInstallResultFromUrl();
    setIos(isIosDevice(navigator.userAgent, navigator.maxTouchPoints));
  }, []);

  function toggle(id: NoteAppId) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function startInstall() {
    const url = startInstallUrl([...selected], current);
    if (!url || starting) return;
    setStarting(true);
    window.location.assign(await withSessionHandoff(url, null, signedIn));
  }

  const titleOf = (id: NoteAppId) => noteApps.find((a) => a.id === id)?.title ?? id;

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-6 pb-28">
      <header className="flex flex-col gap-2">
        <Link href="/settings" className="self-start text-sm text-[var(--sub)] focus:ring-2 focus:ring-[var(--accent)]">
          ← 設定
        </Link>
        <h1 className="text-lg font-bold">ほかのノート</h1>
        <p className="text-xs text-[var(--sub)]">
          ノートシリーズのほかのアプリです。{selecting ? "ホーム画面に入れるノートを選んでください。" : "押すと新しいタブで開きます。"}
        </p>
      </header>

      {selecting ? (
        <ol className="list-decimal rounded-2xl bg-[var(--accent-soft)] py-3 pr-4 pl-8 text-xs leading-relaxed text-[var(--ink)]">
          <li>入れたいノートに、チェックを付けます</li>
          <li>画面の下の「選んだ○個を入れる」を押します</li>
          <li>ノートが1つずつ開くので、そのたびに「ホーム画面に入れる」を押します</li>
        </ol>
      ) : null}

      {result ? (
        <p role="status" className="rounded-2xl bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--ink)]">
          {result.done.length > 0 ? `ホーム画面に入れました: ${result.done.map(titleOf).join("、")}。` : "入れたノートはありませんでした。"}
          {result.skipped.length > 0 ? ` 入れなかったノート: ${result.skipped.map(titleOf).join("、")}。` : ""}
        </p>
      ) : null}

      {ios ? (
        <p className="text-xs text-[var(--sub)]">
          iPhone・iPad では、まとめては入れられません。ノートを開いて、共有メニューの「ホーム画面に追加」から入れてください。
        </p>
      ) : (
        <button
          type="button"
          onClick={() => {
            setSelecting((v) => !v);
            setSelected(new Set());
          }}
          className="self-start rounded-full border border-[var(--line)] px-4 py-2 text-xs font-bold text-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]"
        >
          {selecting ? "選ぶのをやめる" : "まとめてホーム画面に入れる"}
        </button>
      )}

      <ul className="grid grid-cols-2 gap-3">
        {noteApps.map((app) => (
          <li key={app.id}>
            {selecting && app.url !== null && !INSTALL_EXCLUDED.includes(app.id) ? (
              <SelectableCard app={app} current={app.id === current} checked={selected.has(app.id)} onToggle={() => toggle(app.id)} />
            ) : (
              <OtherNoteCard app={app} current={app.id === current} signedIn={signedIn} />
            )}
          </li>
        ))}
      </ul>

      {selecting ? (
        // 下のタブ(BottomNav。z-40)より前に出す。後ろに隠れると、チェックしたあとに押すボタンが見えなくなる。
        <div className="fixed inset-x-0 bottom-0 z-50 border-t border-[var(--line)] bg-[var(--surface)] px-4 pt-3 [padding-bottom:max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-md flex-col gap-1">
            <button
              type="button"
              disabled={selected.size === 0 || starting}
              onClick={() => void startInstall()}
              className="rounded-2xl bg-[var(--accent)] px-4 py-3 text-sm font-bold text-white focus:ring-2 focus:ring-[var(--accent)] disabled:opacity-50"
            >
              {selected.size === 0 ? "入れるノートを選んでください" : `選んだ${selected.size}個を入れる`}
            </button>
            <p className="text-center text-[11px] text-[var(--sub)]">1つずつ開くので、そのたびに「ホーム画面に入れる」を押してください。</p>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function SelectableCard({ app, current, checked, onToggle }: { app: (typeof noteApps)[number]; current: boolean; checked: boolean; onToggle: () => void }) {
  return (
    <label className={`${cardClass} cursor-pointer ${checked ? "border-[var(--accent)] bg-[var(--accent-soft)]" : ""}`}>
      <span className="flex items-start justify-between">
        <span aria-hidden="true" className="text-3xl leading-none">
          {app.icon}
        </span>
        <input type="checkbox" checked={checked} onChange={onToggle} aria-label={app.title} className="h-5 w-5 accent-[var(--accent)]" />
      </span>
      <span className="mt-3 text-[15px] font-bold">{app.title}</span>
      <span className="text-xs text-[var(--sub)]">{app.description}</span>
      {current ? <span className="mt-1 text-xs font-bold text-[var(--accent)]">いま開いているノート</span> : null}
    </label>
  );
}

// ポップアップとして止められないよう、タブは押した瞬間に開き、トークンを更新できたら行き先を差し替える。
async function openWithHandoff(event: MouseEvent<HTMLAnchorElement>, url: string, id: NoteAppId) {
  event.preventDefault();
  const tab = window.open("about:blank", "_blank");
  if (tab) tab.opener = null;
  const target = await withSessionHandoff(url, id, true);
  if (tab) tab.location.href = target;
  else window.location.href = target;
}

function OtherNoteCard({
  app,
  current,
  signedIn,
}: {
  app: (typeof noteApps)[number];
  current: boolean;
  signedIn: boolean;
}) {
  const body = (
    <>
      <span aria-hidden="true" className="text-3xl leading-none">
        {app.icon}
      </span>
      <span className="mt-3 text-[15px] font-bold">{app.title}</span>
      <span className="text-xs text-[var(--sub)]">{app.description}</span>
    </>
  );
  if (current) {
    return (
      <div className={`${cardClass} bg-[var(--surface-2)]`} aria-current="page">
        {body}
        <span className="mt-1 text-xs font-bold text-[var(--accent)]">いま開いているノート</span>
      </div>
    );
  }
  if (app.url === null) {
    return (
      <div className={`${cardClass} opacity-60`}>
        {body}
        <span className="mt-1 text-xs font-bold text-[var(--sub)]">更新予定</span>
      </div>
    );
  }
  const handoff = signedIn && !HANDOFF_EXCLUDED.includes(app.id);
  const url = app.url;
  return (
    <a
      href={url}
      onClick={handoff ? (event) => void openWithHandoff(event, url, app.id) : undefined}
      target="_blank"
      rel="noopener noreferrer"
      className={`${cardClass} focus:ring-2 focus:ring-[var(--accent)] active:bg-[var(--surface-2)]`}
    >
      {body}
      <span className="mt-1 text-xs font-bold text-[var(--accent)]">開く ↗</span>
    </a>
  );
}
