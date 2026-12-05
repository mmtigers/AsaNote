"use client";

import { ReleaseNotice } from "@note/core/components/ReleaseNotice";
import { AppHeader } from "@/components/AppHeader";
import { ComingSoon } from "@/components/ComingSoon";
import { releases } from "@/data/releases";
import { useLastSeenVersion } from "@/lib/releaseSeen";

// ホーム。ゆめの一覧(空の風船とリスト)は、これから作る(docs/SPEC.md §13 の 6)。
export default function Home() {
  const lastSeenVersion = useLastSeenVersion();
  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4">
        <ReleaseNotice latest={releases[0]} lastSeenVersion={lastSeenVersion} />
        <ComingSoon signedOutMessage="ゆめノートは、家族で「いつかやりたいこと」をメモして共有するアプリです。使うにはログインしてください。" />
      </main>
    </>
  );
}
