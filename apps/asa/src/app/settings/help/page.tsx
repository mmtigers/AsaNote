"use client";

import { HelpView } from "@note/core/platform/components/HelpView";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { helpContent } from "@/data/help";

// 設定 › 使い方(#648)。ログインしていなくても読める。
export default function HelpPage() {
  return (
    <SettingsPage title="使い方" requireLogin={false} signedIn loading={false}>
      <HelpView content={helpContent} />
    </SettingsPage>
  );
}
