"use client";

import { useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { ChildProfilesSection } from "@note/core/family/components/ChildProfilesSection";
import { useChildProfiles } from "@/lib/useChildProfiles";
import { otherSharedNoteTitles } from "@note/core/platform/noteApps";

// お子さまを共通で使う、ほかのノートの名前(#534。noteApps から作る)。
const OTHER_NOTES = otherSharedNoteTitles("eiga", { short: true }).join("・");

// 設定 › お子さま。名前・誕生日の登録と変更、削除(SPEC §5・§6)。お子さまは、ほかのノートと共通。
export default function ChildrenSettingsPage() {
  const { profiles, error: loadError, reload, authLoading, signedIn, userId } = useChildProfiles();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const message = errorMessage ?? loadError;

  return (
    <SettingsPage title="お子さま" requireLogin signedIn={signedIn} loading={authLoading || (signedIn && profiles === null)}>
      {message && (
        <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          {message}
        </p>
      )}
      {signedIn && userId && (
        <ChildProfilesSection
          profiles={profiles ?? []}
          currentUserId={userId}
          onChanged={reload}
          onError={setErrorMessage}
          intro={
            <>
              誕生日を入れると、誕生日から学年(小学生・中学生など)を求め、「子どもにオススメ」の時期に合う映画を「家族で」観る候補にします。
              誕生日がない子は「いつでも」の映画だけが候補になります。名前・誕生日の変更は家族の誰でもできます。お子さまは、ほかのノート({OTHER_NOTES})と共通です。
            </>
          }
          birthdayHint="任意。学年を求めて、観る候補の映画を決めるのに使います"
          deleteNote="えいがノートでのこの子へのオススメは外れます(観た記録は残ります)。"
        />
      )}
    </SettingsPage>
  );
}
