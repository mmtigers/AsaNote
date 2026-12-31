"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { withSessionHandoff } from "../handoffLink";
import { nextInstallUrl, parseInstallParams, type InstallProgress } from "../installFlow";
import { noteApps, type NoteAppId } from "../noteApps";
import { parseHandoffCode } from "../sessionHandoff";
import { getSupabaseClient } from "../supabase/client";

// 「ほかのノート」のまとめてインストール(installFlow.ts)で開かれたノートに出す、インストールの案内。
// URL に install=1 が付いて開かれたときだけ、画面いっぱいに出る(ふだんは何も出さず、何もしない)。
// 「ホーム画面に入れる」を押すとインストールのダイアログを出し、入れても飛ばしても、次のノートへ進む。
// 各アプリの layout に、`<InstallBridge appId="..." />` を 1 つ置く。

// ダイアログを出せるようになる(beforeinstallprompt)のを待つ時間。来なければ、入れられない・すでに入っていると案内する。
const WAIT_MS = 4000;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Phase = "waiting" | "ready" | "unavailable" | "dismissed" | "standalone" | "moving";

/**
 * 次のノートへログインを引き継ぐか(#695)。この部品は AuthProvider の外に置くので、useAuth() では分からない。
 * - 引き継ぎのコード付きで開かれた: true(ログインの交換がまだ終わっていなくても、引き継ぐ側に倒す)
 * - この端末にセッションがある: true
 * - 確かめられない(Supabase 未設定など): true(関数が断るだけで、次のノートは開く)
 * ログインしていないと分かったときだけ false にして、引き継ぎのコードを作りに行かない。
 */
async function shouldHandoff(arrivedWithHandoff: boolean): Promise<boolean> {
  if (arrivedWithHandoff) return true;
  try {
    const { data } = await getSupabaseClient().auth.getSession();
    return data.session !== null;
  } catch {
    return true;
  }
}

export function InstallBridge({ appId }: { appId: NoteAppId }) {
  const [progress, setProgress] = useState<InstallProgress | null>(null);
  const [phase, setPhase] = useState<Phase>("waiting");
  const promptEvent = useRef<BeforeInstallPromptEvent | null>(null);
  const moving = useRef(false);
  // 引き継ぎのコード付きで開かれたか。AuthProvider がすぐ URL から消すので、最初に一度だけ読む。
  const arrivedWithHandoff = useRef(false);

  // 最初に開かれたときの URL だけを見る(画面の移動で query が消えても、案内は続ける)。
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- URL はブラウザでしか読めない(SSR と水和の不一致を避ける)
    arrivedWithHandoff.current = parseHandoffCode(window.location.hash ?? "") !== null;
    setProgress(parseInstallParams(window.location.search));
  }, []);

  const advance = useCallback(
    async (result: "done" | "skip") => {
      if (!progress || moving.current) return;
      moving.current = true;
      setPhase("moving");
      const url = nextInstallUrl(progress, appId, result);
      if (!url) {
        moving.current = false;
        setProgress(null);
        return;
      }
      window.location.assign(await withSessionHandoff(url, null, await shouldHandoff(arrivedWithHandoff.current)));
    },
    [progress, appId],
  );

  useEffect(() => {
    if (!progress) return;
    const onPrompt = (event: Event) => {
      event.preventDefault();
      promptEvent.current = event as BeforeInstallPromptEvent;
      setPhase((p) => (p === "waiting" || p === "unavailable" ? "ready" : p));
    };
    const onInstalled = () => void advance("done");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    const standalone = window.matchMedia?.("(display-mode: standalone)").matches === true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 表示モードはブラウザでしか分からない
    if (standalone) setPhase("standalone");
    const timer = window.setTimeout(() => setPhase((p) => (p === "waiting" ? "unavailable" : p)), WAIT_MS);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [progress, advance]);

  const install = useCallback(async () => {
    const event = promptEvent.current;
    if (!event) return;
    promptEvent.current = null;
    try {
      await event.prompt();
      const choice = await event.userChoice;
      // 断られたときは、同じイベントをもう一度は使えないので、「次へ」だけにする。
      if (choice.outcome === "accepted") void advance("done");
      else setPhase("dismissed");
    } catch {
      setPhase("unavailable");
    }
  }, [advance]);

  if (!progress) return null;

  const title = noteApps.find((a) => a.id === appId)?.title ?? "このノート";
  const total = progress.done.length + progress.skipped.length + progress.queue.length + 1;
  const position = progress.done.length + progress.skipped.length + 1;
  const last = progress.queue.length === 0;

  const message = {
    waiting: "ようすを確かめています…",
    ready: `${title}をホーム画面に入れると、アプリのように開けます。`,
    unavailable: "すでに入っているか、このブラウザでは入れられません。次へ進みましょう。",
    dismissed: "入れませんでした。あとで、このノートを開いて入れられます。",
    standalone: `${title}は、すでにアプリとして開いています。次へ進みましょう。`,
    moving: "次へ移動しています…",
  }[phase];

  return (
    <div role="dialog" aria-modal="true" aria-label={`${title}をインストール`} className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--bg)] px-6">
      <div className="flex w-full max-w-sm flex-col gap-4 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 text-center shadow-sm">
        <p className="text-xs text-[var(--sub)]">
          まとめてインストール {position} / {total}
        </p>
        <h1 className="text-lg font-bold text-[var(--ink)]">{title}</h1>
        <p role="status" className="text-sm text-[var(--sub)]">
          {message}
        </p>
        {phase === "ready" ? (
          <button type="button" onClick={() => void install()} className="rounded-2xl bg-[var(--accent-strong)] px-4 py-3 text-sm font-bold text-[var(--accent-ink)]">
            ホーム画面に入れる
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => void advance(phase === "standalone" ? "done" : "skip")}
          disabled={phase === "moving"}
          className="rounded-2xl border border-[var(--line)] px-4 py-3 text-sm font-bold text-[var(--ink)] disabled:opacity-50"
        >
          {phase === "ready" || phase === "waiting" ? "入れずに次へ" : last ? "終わる" : "次へ"}
        </button>
      </div>
    </div>
  );
}
