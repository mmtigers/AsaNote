"use client";

import { useId, useRef, useState } from "react";

interface TagChipsProps {
  options: readonly string[];
  selected: readonly string[];
  onToggle: (tag: string) => void;
  /** 渡すと「＋追加」を出す。単一選択の項目(夕食など)には渡さない。 */
  onAdd?: (tag: string) => void;
  /** 1行に等分で並べる(2〜3択の項目用)。 */
  segmented?: boolean;
}

// 自由入力のタグの上限(文字)。
export const TAG_MAX_LENGTH = 30;

const chipClass = (on: boolean) =>
  `inline-flex min-h-11 items-center justify-center rounded-full border px-3 py-1.5 text-[13px] ${
    on
      ? "border-[var(--accent-strong)] bg-[var(--accent-strong)] text-[var(--accent-ink)]"
      : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
  }`;

// タップで選ぶ(複数選択可)チップの並び。「＋追加」でその場で自由入力のタグを足せる。
// 入力したタグは「追加」・Enter に加えて、入力欄から離れたときにも確定する(ほかの項目を押しても捨てない。#565)。
export function TagChips({ options, selected, onToggle, onAdd, segmented }: TagChipsProps) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const hintId = useId();
  // 確定した直後に、入力欄が消えるときの blur などでもう一度確定しないよう、入力中の文字を同期的に持つ。
  const draftRef = useRef("");

  function changeDraft(value: string) {
    draftRef.current = value;
    setDraft(value);
  }

  function commit() {
    const tag = draftRef.current.trim();
    draftRef.current = "";
    if (tag && onAdd) onAdd(tag);
    setDraft("");
    setAdding(false);
  }

  return (
    <div className={segmented ? "flex gap-2" : "flex flex-wrap gap-2"}>
      {options.map((tag) => {
        const on = selected.includes(tag);
        return (
          <button
            key={tag}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(tag)}
            className={`${chipClass(on)} ${segmented ? "flex-1 py-2.5" : ""}`}
          >
            {tag}
          </button>
        );
      })}
      {onAdd &&
        (adding ? (
          <>
            <span className="flex items-center gap-1">
              <input
                aria-label="タグ名"
                aria-describedby={hintId}
                autoFocus
                value={draft}
                maxLength={TAG_MAX_LENGTH}
                onChange={(e) => changeDraft(e.target.value)}
                // 「追加」を押したときも先にここで確定する。確定すると入力欄と「追加」が消えるので、2回は足さない。
                onBlur={commit}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    commit();
                  }
                }}
                placeholder="タグ名"
                className="w-28 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-[13px]"
              />
              <button type="button" onClick={commit} className="inline-flex min-h-11 items-center rounded-full bg-[var(--accent-soft)] px-3 py-1.5 text-[13px] font-semibold text-[var(--accent-text)]">
                追加
              </button>
            </span>
            <p id={hintId} className="basis-full text-[12px] text-[var(--sub)]">
              {TAG_MAX_LENGTH}文字まで。長い内容はメモ欄へ
            </p>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex min-h-11 items-center rounded-full border border-dashed border-[var(--line)] px-3 py-1.5 text-[13px] text-[var(--sub)]"
          >
            ＋追加
          </button>
        ))}
    </div>
  );
}
