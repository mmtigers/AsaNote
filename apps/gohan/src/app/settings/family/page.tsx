"use client";

import { useEffect, useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { GroupMemberSections } from "@note/core/family/components/group/GroupMemberSections";
import { GroupOnboardingSections } from "@note/core/family/components/group/GroupOnboardingSections";
import { runAction } from "@note/core/family/group/runAction";
import { useGroupAdmin } from "@note/core/family/group/useGroupAdmin";
import { useMemberDisplayNames } from "@note/core/family/group/useMemberDisplayNames";
import { APP_NAME } from "@/lib/appConfig";
import { useAuth } from "@/lib/auth/AuthProvider";
import { listDisplayNames } from "@/lib/db/recipes";
import { useChildProfiles } from "@/lib/useChildProfiles";
import { otherSharedNoteTitles } from "@note/core/platform/noteApps";

// 家族のグループを共通で使う、ほかのノートの名前(#534。noteApps から作る)。
const OTHER_NOTES = otherSharedNoteTitles("gohan", { short: true }).join("・");

// 端末内に記録を持たないので、グループに参加した後にクラウドから取り込むものは無い。
async function nothingToPull() {}

// 設定 › 家族。グループの作成・参加・招待・脱退。グループは、ほかのノートと共通(SPEC §2・§9.1)。
export default function FamilySettingsPage() {
  const { session, loading: authLoading } = useAuth();
  const { reload } = useChildProfiles();
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const groupAdmin = useGroupAdmin({ appName: APP_NAME, pullFromCloud: nothingToPull, onError: setErrorMessage, onJoined: reload });
  const refreshGroup = groupAdmin.refresh;
  // メンバー一覧は、呼び名を保存した人は呼び名で出す(#545)。グループが変わったら読み直す。
  const displayNames = useMemberDisplayNames(listDisplayNames, session && groupAdmin.group ? `${session.user.id}:${groupAdmin.group.id}` : null);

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
      description={`家族でグループに入ると、同じ図鑑を見て、誰でもレシピを直したり記録したりできます。グループは、ほかのノート(${OTHER_NOTES})と共通です。`}
      requireLogin
      signedIn={!!session}
      loading={authLoading || loading}
    >
      {errorMessage && (
        <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          {errorMessage}
        </p>
      )}
      {session &&
        (groupAdmin.group ? (
          <GroupMemberSections
            admin={groupAdmin}
            currentUserId={session.user.id}
            displayNames={displayNames}
            leaveMessage="グループを抜けますか？あなたが足したレシピと記録は家族に残り、あなたからは見えなくなります。ほかのノートでもグループから抜けます。この操作は取り消せません。"
          />
        ) : (
          <>
            <GroupOnboardingSections
              admin={groupAdmin}
              createDescription="作成すると、招待コードで家族を招けます。同じグループの家族は、同じ図鑑とレシピを見られます(ほかのノートの記録も共有されます)。"
            />
            {/* 入る前にひとりで足したレシピも、入った家族に見える(docs/SPEC.md §2)。 */}
            <p className="px-1 text-xs leading-relaxed text-[var(--sub)]">
              グループに入ると、それまでにひとりで足したレシピと記録も、家族に見えるようになります。
            </p>
          </>
        ))}
    </SettingsPage>
  );
}
