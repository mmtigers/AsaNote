"use client";

import { BackButton } from "./BackHeader";
import { useEffect } from "react";

export interface ReleaseEntry {
  version: string;
  date: string;
  title: string;
  summary: string;
  details: string[];
}

/**
 * アプデの全履歴を表示する専用ページの中身。あさノート・よるノート共通。トップ画面のバナーには最新版の日付だけを
 * 出し、詳細はここに集約する(バージョンを重ねるほどトップ画面が埋まるのを防ぐ)。
 * 履歴(`releases`)と「見た」記録(`markVersionSeen`)はアプリの値なので、props で受け取る。
 */
export function UpdatesView({
  releases,
  markVersionSeen,
}: {
  releases: readonly ReleaseEntry[];
  markVersionSeen: (version: string) => void;
}) {
  useEffect(() => {
    const latest = releases[0];
    if (latest) markVersionSeen(latest.version);
  }, [releases, markVersionSeen]);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-6 pb-10">
      {/* 戻るは BackHeader と同じ形(#537)。設定から開いたら設定へ、通知などから直接開いたらホームへ戻る(履歴で戻る)。 */}
      <header className="flex flex-col gap-2">
        <BackButton fallbackHref="/" />
        <h1 className="text-lg font-bold">更新履歴</h1>
      </header>

      <ul className="flex flex-col gap-4">
        {releases.map((release) => (
          <li
            key={release.version}
            className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3.5"
          >
            <p className="text-sm font-bold text-[var(--ink)]">
              {release.title}{" "}
              <span className="text-[12px] font-normal text-[var(--sub)]">
                v{release.version}・{release.date}
              </span>
            </p>
            <p className="mt-1 text-[13px] text-[var(--sub)]">{release.summary}</p>
            <ul className="mt-2 list-disc pl-4 text-[13px] text-[var(--sub)]">
              {release.details.map((detail, i) => (
                <li key={i}>{detail}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </main>
  );
}
