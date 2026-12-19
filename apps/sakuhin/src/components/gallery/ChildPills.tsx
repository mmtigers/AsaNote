"use client";

import { ChildAvatar } from "@note/core/family/components/ChildAvatar";
import { useChildAvatarUrls } from "@note/core/family/db/childAvatars";
import { displayNameOf, type ChildProfile } from "@/lib/db/childProfiles";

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
  const avatarUrls = useChildAvatarUrls(profiles);
  if (profiles.length <= 1) return null;
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="子ども">
      {profiles.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={p.id === selectedId}
          onClick={() => onSelect(p.id)}
          className={`flex flex-none items-center gap-1.5 rounded-full border py-1.5 pr-3.5 text-[13px] font-bold ${
            p.avatar_path ? "pl-1.5" : "pl-3.5"
          } ${
            p.id === selectedId
              ? "border-[var(--accent-strong)] bg-[var(--accent-strong)] text-[var(--accent-ink)]"
              : "border-[var(--line)] bg-[var(--surface)] text-[var(--sub)]"
          }`}
        >
          {p.avatar_path && <ChildAvatar name={displayNameOf(p)} url={avatarUrls.get(p.avatar_path)} size={24} />}
          {displayNameOf(p)}
        </button>
      ))}
    </div>
  );
}
