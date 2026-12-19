"use client";

import { useCallback, useEffect, useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { ChildProfilesSection } from "@note/core/family/components/ChildProfilesSection";
import { getChildren } from "@note/core/family/db/children";
import { runAction } from "@note/core/family/group/runAction";
import type { Child } from "@note/core/family/types/group";
import { otherSharedNoteTitles } from "@note/core/platform/noteApps";
import { useAuth } from "@/lib/auth/AuthProvider";

// お子さまを共通で使う、ほかのノートの名前(#534。noteApps から作る)。
const OTHER_NOTES = otherSharedNoteTitles("yoru", { short: true }).join("・");

// 設定 › お子さま。登録・名前と誕生日の変更・削除。表示と操作は、ほかのノートと同じ core の ChildProfilesSection(#544)。
// 誕生日はよるノートでは使わないが、ほかのノートと共通の値なので、ここでも見て直せるようにする。
export default function ChildrenSettingsPage() {
  const { session, loading: authLoading } = useAuth();
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [children, setChildren] = useState<Child[]>([]);
  const reloadChildren = useCallback(async () => {
    setChildren(await getChildren());
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!session) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 未ログイン確定後に一度だけローディング表示を止める後始末で、フェッチ自体は発生しない
      setLoading(false);
      return;
    }
    runAction(reloadChildren, "お子さまの取得に失敗しました", setErrorMessage).finally(() => setLoading(false));
  }, [authLoading, session, reloadChildren]);

  return (
    <SettingsPage title="お子さま" requireLogin signedIn={!!session} loading={authLoading || loading}>
      {errorMessage && <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">{errorMessage}</p>}
      {session && (
        <ChildProfilesSection
          profiles={children}
          currentUserId={session.user.id}
          onChanged={() => runAction(reloadChildren, "お子さまの取得に失敗しました", setErrorMessage).then(() => undefined)}
          onError={setErrorMessage}
          intro={
            <>
              2人以上登録すると、記録・タイムライン・傾向で子どもごとに切り替えられるようになります。
              名前・ニックネーム・顔写真・誕生日の変更は家族の誰でもできます。削除は、登録した人だけができます。お子さまは、ほかのノート({OTHER_NOTES})と共通です。
            </>
          }
          birthdayHint="任意。よるノートでは使いません(年齢・学年を出すほかのノートで使います)"
          deleteNote="これまでの記録は残りますが、お子さまの割り当ては外れます。"
        />
      )}
    </SettingsPage>
  );
}
