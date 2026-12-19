"use client";

import { useEffect, useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { GroupMemberSections } from "@note/core/family/components/group/GroupMemberSections";
import { DisplayNameSection } from "@note/core/family/components/DisplayNameSection";
import { listSharedDisplayNames } from "@note/core/family/db/profiles";
import { useMemberDisplayNames } from "@note/core/family/group/useMemberDisplayNames";
import { GroupOnboardingSections } from "@note/core/family/components/group/GroupOnboardingSections";
import { runAction } from "@note/core/family/group/runAction";
import { useGroupAdmin } from "@note/core/family/group/useGroupAdmin";
import { APP_NAME } from "@/lib/appConfig";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useChildProfiles } from "@/lib/useChildProfiles";
import { otherSharedNoteTitles } from "@note/core/platform/noteApps";

// 家族のグループを共通で使う、ほかのノートの名前(#534。noteApps から作る)。
const OTHER_NOTES = otherSharedNoteTitles("sakuhin", { short: true }).join("・");

// 端末内に記録を持たないので、グループに参加した後にクラウドから取り込むものは無い。
async function nothingToPull() {}

// 設定 › 家族。グループの作成・参加・招待・脱退。グループは、ほかのノート(おやノートを除く)と共通。
export default function FamilySettingsPage() {
  const { session, loading: authLoading } = useAuth();
  const { reload } = useChildProfiles();
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const groupAdmin = useGroupAdmin({ appName: APP_NAME, pullFromCloud: nothingToPull, onError: setErrorMessage, onJoined: reload });
  const refreshGroup = groupAdmin.refresh;
  // 家族の呼び名(共通表 user_profiles。#545)。メンバー一覧に出し、自分の呼び名を保存したら読み直す。
  const [namesVersion, setNamesVersion] = useState(0);
  const displayNames = useMemberDisplayNames(
    listSharedDisplayNames,
    session && groupAdmin.group ? `${session.user.id}:${groupAdmin.group.id}:${namesVersion}` : null,
  );

  useEffect(() => {
    if (authLoading) return;
    if (!session) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 未ログイン確定後に一度だけローディング表示を止める後始末で、フェッチ自体は発生しない
      setLoading(false);
      return;
    }
    void runAction(refreshGroup, "共有設定の取得に失敗しました", setErrorMessage).finally(() => setLoading(false));
  }, [authLoading, session, refreshGroup]);

  return (
    <SettingsPage
      title="家族"
      description={`家族でグループに入ると、同じ美術館を見て、どちらでも作品を収蔵できます。グループは、ほかのノート(${OTHER_NOTES})と共通です。`}
      requireLogin
      signedIn={!!session}
      loading={authLoading || loading}
    >
      {errorMessage && (
        <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          {errorMessage}
        </p>
      )}
      {session && <DisplayNameSection onSaved={() => setNamesVersion((v) => v + 1)} />}
      {session &&
        (groupAdmin.group ? (
          <GroupMemberSections
            admin={groupAdmin}
            currentUserId={session.user.id}
            displayNames={displayNames}
            leaveMessage="グループを抜けますか？家族の美術館が見えなくなり、ほかのノートでもグループから抜けます。この操作は取り消せません。"
          />
        ) : (
          <GroupOnboardingSections
            admin={groupAdmin}
            createDescription="作成すると、招待コードで家族を招けます。同じグループの家族は、同じ美術館を見て、作品を収蔵できます(ほかのノートの記録も共有されます)。"
          />
        ))}
    </SettingsPage>
  );
}
