"use client";

import { ReleaseNotice } from "@note/core/platform/components/ReleaseNotice";
import { RecordFlow } from "@/components/RecordFlow";
import { releases } from "@/data/releases";
import { useLastSeenVersion } from "@/lib/releaseSeen";

// ホーム = 「記録する」(あさノート・よるノートと同じ。docs/SPEC.md v0.4)。お手入れの時期・今月のはたらきは「履歴」の上に移した。
export default function Home() {
  const lastSeenVersion = useLastSeenVersion();
  return (
    <>
      <div className="view" style={{ paddingBottom: 0 }}>
        <ReleaseNotice latest={releases[0]} lastSeenVersion={lastSeenVersion} />
      </div>
      <RecordFlow />
    </>
  );
}
