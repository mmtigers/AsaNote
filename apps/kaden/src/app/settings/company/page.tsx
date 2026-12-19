"use client";

import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { CompanyChart } from "@/components/sheets";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useKadenState } from "@/lib/store";

// 設定 › うちの会社をのぞく(うらメニュー)。家電は社員、ブレーカーは会長、あなたが社長。
export default function CompanyPage() {
  const state = useKadenState();
  const { session, loading } = useAuth();
  return (
    <SettingsPage
      title="うちの会社をのぞく"
      description={state ? `じつは、このノートは「株式会社${state.company.name}」の社員名簿でもあります。` : undefined}
      requireLogin
      signedIn={!!session}
      loading={loading || !state}
    >
      {state && (
        <section className="card">
          <CompanyChart state={state} />
        </section>
      )}
    </SettingsPage>
  );
}
