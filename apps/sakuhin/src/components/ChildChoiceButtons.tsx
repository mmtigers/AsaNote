"use client";

import { ChildAvatar } from "@note/core/family/components/ChildAvatar";
import { useChildAvatarUrls } from "@note/core/family/db/childAvatars";
import type { ChildProfile } from "@/lib/db/childProfiles";

// 作者を選ぶボタン列(収蔵・作品の編集で共通)。顔写真があるお子さんは、名前の左に丸い写真を添える。
export function ChildChoiceButtons({
  profiles,
  selectedId,
  onSelect,
}: {
  profiles: ChildProfile[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const avatarUrls = useChildAvatarUrls(profiles);
  return (
    <div className="flex flex-wrap gap-1.5">
      {profiles.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={p.id === selectedId}
          onClick={() => onSelect(p.id)}
          className={`flex flex-none items-center gap-1.5 rounded-full py-1.5 pr-3.5 text-[13px] font-bold ${
            p.avatar_path ? "pl-1.5" : "pl-3.5"
          } ${p.id === selectedId ? "bg-[var(--accent-strong)] text-[var(--accent-ink)]" : "bg-[var(--surface-2)] text-[var(--sub)]"}`}
        >
          {p.avatar_path && <ChildAvatar name={p.name} url={avatarUrls.get(p.avatar_path)} size={24} />}
          {p.name}
        </button>
      ))}
    </div>
  );
}
