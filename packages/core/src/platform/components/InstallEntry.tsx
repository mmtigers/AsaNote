"use client";

import { useEffect, useState } from "react";
import { useAuth } from "../auth";
import { withSessionHandoff } from "../handoffLink";
import { clearInstallResultFromUrl, installableApps, isIosDevice, parseInstallResult, startInstallUrl, type InstallResult } from "../installFlow";
import type { NoteAppId } from "../noteApps";
import { InstallResultNotice, SelectableCard } from "./InstallParts";

// ノートシリーズの入口のページ(未ログインでも開ける)。入れたいノートを選んで、ホーム画面にまとめて入れる(Android の Chrome 向け。
// 流れは installFlow.ts。終わったら、このページへ戻る)。ログインは要らない。ログイン中なら、次のノートへもログインを引き継ぐ。
// このページを置くノート(`current`)の `/install` に置くこと(installFlow の INSTALL_ENTRY_PATH)。
export function InstallEntry({ current }: { current: NoteAppId }) {
  const { session } = useAuth();
  const signedIn = session !== null;
  const apps = installableApps();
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

  const allSelected = selected.size === apps.length;

  async function start() {
    const url = startInstallUrl([...selected], current, true);
    if (!url || starting) return;
    setStarting(true);
    window.location.assign(await withSessionHandoff(url, null, signedIn));
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-6 pb-28">
      <header className="flex flex-col gap-2">
        <h1 className="text-lg font-bold">ノートシリーズ</h1>
        <p className="text-xs text-[var(--sub)]">
          使いたいノートを選ぶと、スマホのホーム画面に、アプリのように入れられます。ログインは要りません。
        </p>
      </header>

      {result ? <InstallResultNotice result={result} /> : null}

      {ios ? (
        <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-3 text-xs text-[var(--sub)]">
          iPhone・iPad では、まとめては入れられません。入れたいノートをブラウザで開いて、共有メニューの「ホーム画面に追加」から入れてください。
        </p>
      ) : (
        <p className="text-xs text-[var(--sub)]">Android の Chrome で使えます。選んだノートが1つずつ開くので、そのたびに「ホーム画面に入れる」を押してください。</p>
      )}

      <button
        type="button"
        onClick={() => setSelected(allSelected ? new Set() : new Set(apps.map((a) => a.id)))}
        className="self-start rounded-full border border-[var(--line)] px-4 py-2 text-xs font-bold text-[var(--accent-text)]"
      >
        {allSelected ? "選びなおす" : "すべて選ぶ"}
      </button>

      <ul className="grid grid-cols-2 gap-3">
        {apps.map((app) => (
          <li key={app.id}>
            <SelectableCard app={app} current={false} checked={selected.has(app.id)} onToggle={() => toggle(app.id)} />
          </li>
        ))}
      </ul>

      {ios ? null : (
        // 下のタブ(BottomNav。z-40)より前に出す。後ろに隠れると、ノートを選んだあとに押すボタンが見えなくなる(OtherNotes と同じ)。
        <div className="fixed inset-x-0 bottom-0 z-50 border-t border-[var(--line)] bg-[var(--surface)] px-4 pt-3 [padding-bottom:max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-md">
            <button
              type="button"
              disabled={selected.size === 0 || starting}
              onClick={() => void start()}
              className="w-full rounded-2xl bg-[var(--accent-strong)] px-4 py-3 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-50"
            >
              {selected.size === 0 ? "入れるノートを選んでください" : `選んだ${selected.size}個を入れる`}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
