"use client";

import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { ExportSection } from "@/components/ExportSection";
import { useDreamBoard } from "@/lib/useDreamBoard";

// 設定 › データの書き出し(SPEC §7.3)。
export default function ExportSettingsPage() {
  const { loading, signedIn, me, dreams, people, names, today, currentYear, error } = useDreamBoard();

  return (
    <SettingsPage title="データの書き出し" requireLogin signedIn={signedIn} loading={loading}>
      {error && (
        <p role="alert" className="rounded-xl bg-[var(--holiday-soft)] px-4 py-3 text-sm text-[var(--holiday)]">
          {error}
        </p>
      )}
      {signedIn && <ExportSection dreams={dreams} people={people} names={names} me={me} today={today} currentYear={currentYear} />}
    </SettingsPage>
  );
}
