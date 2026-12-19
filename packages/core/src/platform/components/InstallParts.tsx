"use client";

import { noteApps, type NoteAppId } from "../noteApps";
import type { InstallResult } from "../installFlow";

// まとめてインストールの選択画面(OtherNotes・InstallEntry)で共通の部品。

export const cardClass = "flex h-full flex-col gap-1 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm";

const titleOf = (id: NoteAppId) => noteApps.find((a) => a.id === id)?.title ?? id;

/** インストールの流れから戻ったときに出す、入れた/入れなかったノート。 */
export function InstallResultNotice({ result }: { result: InstallResult }) {
  return (
    <p role="status" className="rounded-2xl bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--ink)]">
      {result.done.length > 0 ? `ホーム画面に入れました: ${result.done.map(titleOf).join("、")}。` : "入れたノートはありませんでした。"}
      {result.skipped.length > 0 ? ` 入れなかったノート: ${result.skipped.map(titleOf).join("、")}。` : ""}
    </p>
  );
}

/** チェックボックスつきのノートのカード。 */
export function SelectableCard({
  app,
  current,
  checked,
  onToggle,
}: {
  app: (typeof noteApps)[number];
  current: boolean;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <label className={`${cardClass} cursor-pointer ${checked ? "border-[var(--accent)] bg-[var(--accent-soft)]" : ""}`}>
      <span className="flex items-start justify-between">
        <span aria-hidden="true" className="text-3xl leading-none">
          {app.icon}
        </span>
        <input type="checkbox" checked={checked} onChange={onToggle} aria-label={app.title} className="h-5 w-5 accent-[var(--accent)]" />
      </span>
      <span className="mt-3 text-[15px] font-bold">{app.title}</span>
      <span className="text-xs text-[var(--sub)]">{app.description}</span>
      {current ? <span className="mt-1 text-xs font-bold text-[var(--accent-text)]">いま開いているノート</span> : null}
    </label>
  );
}
