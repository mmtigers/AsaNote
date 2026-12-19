"use client";

// 連絡メモ画面の上部の切替(詳細設定 / 今週 / これまで)。子ども切替と同じ丸いピル型。
export type LiaisonMemoTab = "settings" | "current" | "history";

const TABS: { id: LiaisonMemoTab; label: string }[] = [
  { id: "settings", label: "詳細設定" },
  { id: "current", label: "今週" },
  { id: "history", label: "これまで" },
];

export function LiaisonMemoTabs({ value, onChange }: { value: LiaisonMemoTab; onChange: (tab: LiaisonMemoTab) => void }) {
  return (
    <div className="flex gap-2" role="tablist" aria-label="連絡メモの表示">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === value}
          onClick={() => onChange(t.id)}
          className={`flex-1 rounded-full px-4 py-2 text-sm ${t.id === value ? "bg-[var(--accent-strong)] font-bold text-[var(--accent-ink)]" : "border border-[var(--line)]"}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
