"use client";

import { useState } from "react";
import { BottomSheet as Sheet } from "@note/core/platform/components/Dialog";
import { useUnsavedChangesGuard } from "@note/core/platform/components/UnsavedChanges";
import { ActionError } from "@note/core/platform/components/FormError";
import { MAX_CHECK_LENGTH, MAX_TITLE_LENGTH } from "@/lib/progress";
import type { useIe } from "@/lib/useIe";

type Ie = ReturnType<typeof useIe>;

// 「毎年のことを足す」(docs/SPEC.md §5)。題名・毎年の月・チェック(1行に1つ。空なら題名が1つのチェックになる)。
export function NewItemSheet({ ie, onClose, onCreated }: { ie: Ie; onClose: () => void; onCreated: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [month, setMonth] = useState(ie.now.month);
  const [lines, setLines] = useState("");
  const [saving, setSaving] = useState(false);
  // 足す項目の id(保存をやり直しても同じ項目になり、二重にならない。#487)。
  const [id] = useState(() => crypto.randomUUID());
  // 入力途中に Esc・背景のタップ・「やめる」で閉じるときは確かめる(#514)。
  const guard = useUnsavedChangesGuard(!saving && (title.trim() !== "" || lines.trim() !== "" || month !== ie.now.month));
  const close = () => guard.confirmLeave(onClose);

  async function save() {
    if (!title.trim()) return;
    setSaving(true);
    const created = await ie.actions.createItem({ id, title, month, checks: lines.split("\n").map((l) => l.slice(0, MAX_CHECK_LENGTH)) });
    setSaving(false);
    if (created) onCreated(created.id);
  }

  return (
    <Sheet title="毎年のことを足す" onClose={close}>
      <h2 className="hand text-xl">毎年のことを足す</h2>
      <label className="mt-3 flex flex-col gap-1 text-[13px] text-[var(--sub)]">
        {/* 必須は見た目で示し、読み上げには aria-required で伝える(名前は「題名」のまま。#598)。 */}
        <span>
          題名<span aria-hidden="true">(必須)</span>
        </span>
        <input
          value={title}
          required
          aria-required="true"
          maxLength={MAX_TITLE_LENGTH}
          placeholder="例 エアコンの掃除"
          onChange={(e) => setTitle(e.target.value)}
          className="rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-base text-[var(--ink)]"
        />
      </label>
      <label className="mt-3 flex flex-col gap-1 text-[13px] text-[var(--sub)]">
        毎年の月
        <select
          value={month}
          onChange={(e) => setMonth(Number(e.target.value))}
          className="rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-base text-[var(--ink)]"
        >
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <option key={m} value={m}>
              {m}月
            </option>
          ))}
        </select>
      </label>
      <label className="mt-3 flex flex-col gap-1 text-[13px] text-[var(--sub)]">
        チェック(1行に1つ。空なら題名が1つのチェックになります)
        <textarea
          rows={4}
          value={lines}
          onChange={(e) => setLines(e.target.value)}
          className="rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-base text-[var(--ink)]"
        />
      </label>
      {/* 足すのに失敗したら、シートの中(ボタンの近く)に出す(#515)。 */}
      <ActionError message={ie.error} className="mt-4" />
      {/* 題名が空の間は、押せない理由をボタンの近くに出す(#598)。 */}
      {!title.trim() && (
        <p id="new-item-reason" className="mt-4 text-[13px] text-[var(--sub)]">
          題名を入れると足せます
        </p>
      )}
      <div className={`${title.trim() ? "mt-5" : "mt-2"} flex items-center gap-3`}>
        <button
          type="button"
          aria-describedby={title.trim() ? undefined : "new-item-reason"}
          disabled={saving || !title.trim()}
          onClick={() => void save()}
          className="rounded-full bg-[var(--accent-strong)] px-6 py-2.5 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-50"
        >
          {saving ? "足しています..." : "足す"}
        </button>
        <button type="button" onClick={close} className="px-3 py-2 text-sm text-[var(--sub)]">
          やめる
        </button>
      </div>
      {guard.dialog}
    </Sheet>
  );
}
