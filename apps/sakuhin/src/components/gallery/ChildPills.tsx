"use client";

import type { ChildProfile } from "@/lib/db/childProfiles";

// 子どもの切り替え(core の ChildSwitcher と同じ形)。子どもが2人以上のときだけ出す。
export function ChildPills({
  profiles,
  selectedId,
  onSelect,
}: {
  profiles: ChildProfile[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  if (profiles.length <= 1) return null;
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="子ども">
      {profiles.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={p.id === selectedId}
          onClick={() => onSelect(p.id)}
          className={`flex-none rounded-full px-3.5 py-1.5 text-[13px] font-bold ${
            p.id === selectedId ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "bg-[var(--surface-2)] text-[var(--sub)]"
          }`}
        >
          {p.name}
        </button>
      ))}
    </div>
  );
}
