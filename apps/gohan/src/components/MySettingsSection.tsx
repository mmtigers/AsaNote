"use client";

import { useState } from "react";
import { runAction } from "@note/core/family/group/runAction";
import { MAX_DISPLAY_NAME_LENGTH, saveMyUserSettings, type UserSettings } from "@/lib/db/userSettings";

// 「自分の情報」の区画(docs/SPEC.md §2・§5)。呼び名だけ。任意で、書けるのは本人だけ。
export function MySettingsSection({
  userId,
  initial,
  onSaved,
  onError,
}: {
  userId: string;
  initial: UserSettings;
  onSaved: (saved: UserSettings) => void;
  onError: (message: string | null) => void;
}) {
  const [displayName, setDisplayName] = useState(initial.displayName ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function save() {
    onError(null);
    setSaved(false);
    setSaving(true);
    const input: UserSettings = { displayName: displayName.trim() || null };
    const result = await runAction(() => saveMyUserSettings(userId, input), "自分の情報の保存に失敗しました", onError);
    if (result.ok) {
      setSaved(true);
      onSaved(input);
    }
    setSaving(false);
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-[var(--surface-2)] p-4">
      <label className="flex flex-col gap-1 text-[13px] font-bold">
        呼び名
        <span className="text-xs font-normal text-[var(--sub)]">記録表の行と「家族のひとこと」に出ます(例: ママ、パパ)。同じ家族のメンバーに見えます</span>
        <input
          value={displayName}
          onChange={(event) => {
            setDisplayName(event.target.value);
            setSaved(false);
          }}
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          placeholder="呼び名(任意)"
          className="rounded-xl bg-[var(--surface)] px-3 py-2 text-base font-normal outline-none placeholder:text-[var(--sub)] focus:ring-2 focus:ring-[var(--accent)]"
        />
      </label>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="rounded-full bg-[var(--accent-strong)] px-6 py-2.5 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-60"
        >
          {saving ? "保存中..." : "保存"}
        </button>
        {saved && (
          <p role="status" className="text-xs text-[var(--sub)]">
            保存しました
          </p>
        )}
      </div>
    </section>
  );
}
