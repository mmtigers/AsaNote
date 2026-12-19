"use client";

import { useState } from "react";
import { runAction } from "@note/core/family/group/runAction";
import { MAX_DISPLAY_NAME_LENGTH, birthYearOptions, saveMyUserSettings, type UserSettings } from "@/lib/db/userSettings";

// 「自分の情報」の区画(SPEC §6・§9.2)。呼び名と生まれ年。どちらも任意で、書けるのは本人だけ。
// 生まれ年は、打ち間違いが無いよう選択肢から選ぶ(今年〜1930年。「入れない」も選べる)。
export function MySettingsSection({
  userId,
  initial,
  currentYear,
  onSaved,
  onError,
}: {
  userId: string;
  initial: UserSettings;
  currentYear: number;
  onSaved: (saved: UserSettings) => void;
  onError: (message: string | null) => void;
}) {
  const [displayName, setDisplayName] = useState(initial.displayName ?? "");
  const [birthYear, setBirthYear] = useState<number | null>(initial.birthYear);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function save() {
    onError(null);
    setSaved(false);
    setSaving(true);
    const input: UserSettings = { displayName: displayName.trim() || null, birthYear };
    const result = await runAction(() => saveMyUserSettings(userId, input, currentYear), "自分の情報の保存に失敗しました", onError);
    if (result.ok) {
      setSaved(true);
      onSaved(input);
    }
    setSaving(false);
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-[var(--surface-2)] p-4">
      <p className="text-xs leading-relaxed text-[var(--sub)]">
        どちらも任意です。同じ家族のメンバーに見えます。
      </p>
      <label className="flex flex-col gap-1 text-[13px] font-bold">
        呼び名
        <span className="text-xs font-normal text-[var(--sub)]">「自分」のゆめと、コメントを書いた人の名前に出ます(例: ママ、パパ)</span>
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
      <label className="flex flex-col gap-1 text-[13px] font-bold">
        生まれ年
        <span className="text-xs font-normal text-[var(--sub)]">入れると、「自分が60歳になったら」のように、自分の年齢でゆめの時期を書けます</span>
        <select
          value={birthYear ?? ""}
          onChange={(event) => {
            setBirthYear(event.target.value ? Number(event.target.value) : null);
            setSaved(false);
          }}
          className="rounded-xl bg-[var(--surface)] px-3 py-2 text-base font-normal outline-none focus:ring-2 focus:ring-[var(--accent)]"
        >
          <option value="">入れない</option>
          {birthYearOptions(currentYear).map((year) => (
            <option key={year} value={year}>
              {year}年
            </option>
          ))}
        </select>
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
