"use client";

import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { ExportSection } from "@/components/ExportSection";
import { useDreamBoard } from "@/lib/useDreamBoard";

// 設定 › データ(SPEC §7.3)。書き出しの画面。名前・アイコン・パスはほかのノートの「データ」とそろえる(#538。古い /settings/export はここへ移す)。
export default function ExportSettingsPage() {
  const { loading, signedIn, me, dreams, people, names, today, currentYear, error } = useDreamBoard();

  return (
    <SettingsPage title="データ" requireLogin signedIn={signedIn} loading={loading}>
      {error && (
        <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      {signedIn && <ExportSection dreams={dreams} people={people} names={names} me={me} today={today} currentYear={currentYear} />}
    </SettingsPage>
  );
}
