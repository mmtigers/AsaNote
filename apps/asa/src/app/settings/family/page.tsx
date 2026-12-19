"use client";

import { useEffect, useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { GroupMemberSections } from "@note/core/family/components/group/GroupMemberSections";
import { DisplayNameSection } from "@note/core/family/components/DisplayNameSection";
import { listSharedDisplayNames } from "@note/core/family/db/profiles";
import { useMemberDisplayNames } from "@note/core/family/group/useMemberDisplayNames";
import { GroupOnboardingSections } from "@note/core/family/components/group/GroupOnboardingSections";
import { runAction } from "@note/core/family/group/runAction";
import { useChildrenAdmin } from "@note/core/family/group/useChildrenAdmin";
import { useGroupAdmin } from "@note/core/family/group/useGroupAdmin";
import { useAuth } from "@/lib/auth/AuthProvider";
import { APP_NAME } from "@/lib/appConfig";
import { pullFromCloud } from "@/lib/db/sync";

// 設定 › 家族。グループの作成・参加・招待・脱退。
// 状態と操作は useGroupAdmin、表示は Group*Sections(core)にあり、ここはログイン状態による出し分けとエラー表示だけ。
export default function FamilySettingsPage() {
  const { session, loading: authLoading } = useAuth();
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // 参加すると、パートナーが登録したお子さまも見えるようになるので、子どもの一覧も読み直す。
  const childrenAdmin = useChildrenAdmin(setErrorMessage);
  const groupAdmin = useGroupAdmin({
    appName: APP_NAME,
    pullFromCloud,
    onError: setErrorMessage,
    onJoined: childrenAdmin.reload,
  });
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
    runAction(refreshGroup, "共有設定の取得に失敗しました", setErrorMessage).finally(() => setLoading(false));
  }, [authLoading, session, refreshGroup]);

  return (
    <SettingsPage
      title="家族"
      description="夫婦・家族単位で記録を共有できます。グループに入ると、どちらが記録しても両方のスマホから見えるようになります。"
      requireLogin
      signedIn={!!session}
      loading={authLoading || loading}
    >
      {errorMessage && <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">{errorMessage}</p>}
      {session && <DisplayNameSection onSaved={() => setNamesVersion((v) => v + 1)} />}
      {session &&
        (groupAdmin.group ? (
          <GroupMemberSections admin={groupAdmin} currentUserId={session.user.id} displayNames={displayNames} />
        ) : (
          <GroupOnboardingSections admin={groupAdmin} />
        ))}
    </SettingsPage>
  );
}
