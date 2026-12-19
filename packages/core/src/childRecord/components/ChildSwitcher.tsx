"use client";

import { UNASSIGNED_FILTER } from "../childFilter";
import { useChildAvatarUrls } from "../../family/db/childAvatars";
import type { Child } from "../../family/types/group";
import { ChildName } from "../../family/components/ChildName";

interface ChildSwitcherProps {
  childList: Child[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  // タイムライン・傾向のような閲覧画面では「すべて」の記録も見られるようにする。
  // 記録フォーム(ホーム画面)では新しい記録は必ず特定の子どもに紐づくため出さない。
  allowAll?: boolean;
  // 子ども未分類(childId が無い)の記録だけを見る選択肢を出す。未分類の記録がある閲覧画面でだけ true にする。
  // 選ぶと onSelect に UNASSIGNED_FILTER が渡る(#127)。
  allowUnassigned?: boolean;
}

// 選んでいるボタンの前に付ける ✓(#528)。色の違いが分からなくても、どれを選んでいるかが形で分かるようにする。
// 読み上げは aria-pressed で伝えるので、✓ は読ませない。
function SelectedMark({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <span aria-hidden="true" className="mr-1">
      ✓
    </span>
  );
}

// 子どもが2人以上いる家庭でのみ意味を持つ切り替えUI。呼び出し側で
// childList.length <= 1 の間はレンダリングしないこと。
export function ChildSwitcher({ childList, selectedId, onSelect, allowAll = false, allowUnassigned = false }: ChildSwitcherProps) {
  const avatarUrls = useChildAvatarUrls(childList);
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1">
      {allowAll && (
        <button
          type="button"
          onClick={() => onSelect(null)}
          aria-pressed={selectedId === null}
          className={`inline-flex min-h-11 flex-none items-center rounded-full px-3.5 text-[13px] font-semibold ${
            selectedId === null
              ? "bg-[var(--accent-strong)] text-[var(--accent-ink)]"
              : "bg-[var(--surface-2)] text-[var(--sub)]"
          }`}
        >
          <SelectedMark show={selectedId === null} />
          すべて
        </button>
      )}
      {childList.map((child) => (
        <button
          key={child.id}
          type="button"
          onClick={() => onSelect(child.id)}
          aria-pressed={child.id === selectedId}
          className={`inline-flex min-h-11 flex-none items-center rounded-full px-3.5 text-[13px] font-semibold ${
            child.id === selectedId
              ? "bg-[var(--accent-strong)] text-[var(--accent-ink)]"
              : "bg-[var(--surface-2)] text-[var(--sub)]"
          }`}
        >
          <SelectedMark show={child.id === selectedId} />
          <ChildName name={child.name} url={child.avatar_path ? avatarUrls.get(child.avatar_path) : null} size={20} />
        </button>
      ))}
      {allowUnassigned && (
        <button
          type="button"
          onClick={() => onSelect(UNASSIGNED_FILTER)}
          aria-pressed={selectedId === UNASSIGNED_FILTER}
          className={`inline-flex min-h-11 flex-none items-center rounded-full px-3.5 text-[13px] font-semibold ${
            selectedId === UNASSIGNED_FILTER
              ? "bg-[var(--accent-strong)] text-[var(--accent-ink)]"
              : "bg-[var(--surface-2)] text-[var(--sub)]"
          }`}
        >
          <SelectedMark show={selectedId === UNASSIGNED_FILTER} />
          未分類
        </button>
      )}
    </div>
  );
}
