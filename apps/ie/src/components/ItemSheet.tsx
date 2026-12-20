"use client";

import { useRef, useState } from "react";
import { CheckLine } from "@/components/CheckLine";
import { BottomSheet as Sheet } from "@note/core/platform/components/Dialog";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { ActionError } from "@note/core/platform/components/FormError";
import { MAX_CHECK_LENGTH, MAX_MEMO_LENGTH, MAX_TITLE_LENGTH, checksOf, progressOf, yearsOf, type Item } from "@/lib/progress";
import type { useIe } from "@/lib/useIe";

type Ie = ReturnType<typeof useIe>;

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

// 項目の詳細(docs/SPEC.md §5)。年のチップで過去の年に切り替えて見られる。今年だけ、チェックの足し引きと月・題名の変更ができる。
export function ItemSheet({ item, ie, onClose }: { item: Item; ie: Ie; onClose: () => void }) {
  const { year: currentYear } = ie.now;
  const [viewYear, setViewYear] = useState(currentYear);
  const [newCheck, setNewCheck] = useState("");
  const [title, setTitle] = useState(item.title);
  const [memo, setMemo] = useState(item.memos[viewYear] ?? "");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const editable = viewYear === currentYear;
  const list = checksOf(item, viewYear);
  const progress = progressOf(item, viewYear);

  function pickYear(y: number) {
    setViewYear(y);
    setMemo(item.memos[y] ?? "");
  }

  // 足し終わるまでは、「足す」も Enter も受け付けない(二度押しで同じ並び順を2回送り、失敗にならないように。#596)。
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  async function add() {
    if (!newCheck.trim() || addingRef.current) return;
    addingRef.current = true;
    setAdding(true);
    try {
      if (await ie.actions.addCheck(item, newCheck)) setNewCheck("");
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  }

  return (
    <Sheet title={item.title} onClose={onClose}>
      {editable ? (
        // 直せる題名は、下線と ✏️ で入力欄だと分かるようにする(見出しと同じ見た目にしない。#597)。
        <div className="flex items-center gap-2 border-b-2 border-dashed border-[var(--line)]">
          <input
            aria-label="題名"
            value={title}
            maxLength={MAX_TITLE_LENGTH}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title.trim() && title.trim() !== item.title && void ie.actions.changeItem(item, { title, month: item.month })}
            className="hand min-w-0 flex-1 rounded-xl bg-transparent px-1 text-2xl"
          />
          <span aria-hidden="true" className="flex-none text-base">
            ✏️
          </span>
        </div>
      ) : (
        <h2 className="hand px-1 text-2xl">{item.title}</h2>
      )}

      <div className="my-2 flex flex-wrap gap-2" role="group" aria-label="年">
        {yearsOf(item, currentYear).map((y) => (
          <button
            key={y}
            type="button"
            aria-pressed={y === viewYear}
            onClick={() => pickYear(y)}
            className={`inline-flex min-h-11 items-center rounded-full px-3 py-1 text-[13px] ${y === viewYear ? "bg-[var(--accent-strong)] text-[var(--accent-ink)]" : "bg-[var(--accent-soft)] text-[var(--sub)]"}`}
          >
            {y}
          </button>
        ))}
      </div>

      {!editable && (
        <p className="mb-1 px-1 text-[13px] text-[var(--sub)]" role="note">
          過去の年は見るだけです
        </p>
      )}
      <div className="grid-paper">
        {list.length === 0 && <p className="min-h-12 py-3 text-sm text-[var(--sub)]">この年の記録はありません</p>}
        {list.map((c) => (
          <CheckLine
            key={c.id}
            check={c}
            readOnly={!editable}
            onToggle={() => editable && void ie.actions.toggle(c)}
            onRemove={editable ? () => ie.actions.removeCheck(c) : undefined}
          />
        ))}
        {editable && (
          <div className="flex min-h-12 items-center gap-2">
            <input
              aria-label="チェックを足す"
              value={newCheck}
              maxLength={MAX_CHECK_LENGTH}
              placeholder="チェックを足す"
              onChange={(e) => setNewCheck(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && void add()}
              className="min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-base"
            />
            <button
              type="button"
              disabled={adding}
              onClick={() => void add()}
              className="rounded-full bg-[var(--accent-strong)] px-4 py-2 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-50"
            >
              {adding ? "足しています..." : "足す"}
            </button>
          </div>
        )}
      </div>
      {progress.total > 0 && (
        <p className="mt-1 px-1 text-xs text-[var(--sub)]">
          {viewYear}年: {progress.done}/{progress.total}
        </p>
      )}

      <label className="mt-4 flex flex-col gap-1 text-[13px] text-[var(--sub)]">
        {viewYear}年のメモ
        <textarea
          rows={3}
          value={memo}
          readOnly={!editable}
          maxLength={MAX_MEMO_LENGTH}
          placeholder={editable ? "今年のメモ(場所・気づいたこと)" : ""}
          onChange={(e) => setMemo(e.target.value)}
          onBlur={() => editable && memo.trim() !== (item.memos[viewYear] ?? "") && void ie.actions.saveMemo(item, viewYear, memo)}
          className={`rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-base text-[var(--ink)] ${editable ? "" : "border-dashed opacity-60"}`}
        />
      </label>

      {editable && (
        <label className="mt-3 flex flex-col gap-1 text-[13px] text-[var(--sub)]">
          毎年の月
          <select
            value={item.month}
            onChange={(e) => void ie.actions.changeItem(item, { title: item.title, month: Number(e.target.value) })}
            className="rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-base text-[var(--ink)]"
          >
            {MONTHS.map((m) => (
              <option key={m} value={m}>
                {m}月
              </option>
            ))}
          </select>
        </label>
      )}

      {/* シートの中の操作の失敗は、シートの中(ボタンの近く)に出す(背面の画面の上は、シートに隠れる。#515)。 */}
      <ActionError message={ie.error} className="mt-4" />
      <div className="mt-5 flex items-center gap-3">
        <button type="button" onClick={onClose} className="rounded-full bg-[var(--accent-strong)] px-6 py-2.5 text-sm font-bold text-[var(--accent-ink)]">
          とじる
        </button>
        {editable && (
          <button
            type="button"
            onClick={() => setConfirmRemove(true)}
            className="px-3 py-2 text-sm text-[var(--sub)]"
          >
            項目を消す
          </button>
        )}
      </div>
      <ConfirmDialog
        open={confirmRemove}
        title={`「${item.title}」を消しますか?`}
        message={removeItemMessage(item.title, yearsOf(item, currentYear).length)}
        confirmLabel="項目を消す"
        tone="danger"
        onConfirm={async () => {
          setConfirmRemove(false);
          if (await ie.actions.removeItem(item)) onClose();
        }}
        onCancel={() => setConfirmRemove(false)}
      />
    </Sheet>
  );
}

/** 項目を消す確認文(#516)。一緒に消える過去の年の記録を書く。 */
export function removeItemMessage(title: string, yearCount: number): string {
  const past = yearCount > 1 ? `${yearCount}年分のチェックとメモも消えます。` : "チェックとメモも消えます。";
  return `「${title}」を消します。${past}元に戻せません。`;
}
