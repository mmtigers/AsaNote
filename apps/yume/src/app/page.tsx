"use client";

import { ReleaseNotice } from "@note/core/components/ReleaseNotice";
import { releases } from "@/data/releases";
import { useLastSeenVersion } from "@/lib/releaseSeen";

// 土台の段階のホーム。やりたいことの一覧は、これから作る(docs/SPEC.md §13 の 5 以降)。
export default function Home() {
  const lastSeenVersion = useLastSeenVersion();
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-8">
      <h1 className="text-xl font-bold">
        ゆめノート
        <small className="ml-2 text-xs font-medium text-[var(--sub)]">〜いつかやりたいこと〜</small>
      </h1>
      <ReleaseNotice latest={releases[0]} lastSeenVersion={lastSeenVersion} />
      <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-6 text-base leading-relaxed text-[var(--sub)]">
        ただいま準備中です。家族で「いつかやりたいこと」を残せるように、これから作っていきます。
      </p>
    </main>
  );
}
