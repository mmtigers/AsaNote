"use client";

import { useEffect, useId, useState } from "react";
import { reportHandledError } from "../../platform/clientErrors";
import { describeErrorForUser } from "../../platform/errors";
import { useToast } from "../../platform/components/Toast";
import { MAX_DISPLAY_NAME_LENGTH, getMyDisplayName, saveMyDisplayName, validateDisplayName } from "../db/profiles";

// 設定 › 家族の「あなたの呼び名」(#545)。家族の既読・コメント・記録の印・メンバー一覧で、メールアドレスの代わりに出る。
// 値は共通表 user_profiles にあり、あさ・よる・かざる・かでんで同じ呼び名になる。
export function DisplayNameSection({ onSaved }: { onSaved?: (name: string | null) => void }) {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const toast = useToast();
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState("");
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getMyDisplayName().then(
      (name) => {
        if (!active) return;
        setSaved(name ?? "");
        setValue(name ?? "");
        setLoaded(true);
      },
      (e: unknown) => {
        if (!active) return;
        console.error(e);
        reportHandledError("load/display-name", e);
        setError(describeErrorForUser(e, "呼び名を読み込めませんでした。時間をおいて開き直してください。"));
        setLoaded(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const changed = value.trim() !== saved.trim();

  async function save() {
    const problem = validateDisplayName(value);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const name = await saveMyDisplayName(value);
      setSaved(name ?? "");
      setValue(name ?? "");
      toast(name ? "呼び名を保存しました" : "呼び名を消しました");
      onSaved?.(name);
    } catch (e) {
      console.error(e);
      reportHandledError("save/display-name", e);
      setError(describeErrorForUser(e, "呼び名を保存できませんでした。もう一度お試しください。"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] p-4">
      <label htmlFor={inputId} className="text-sm font-semibold text-[var(--sub)]">
        あなたの呼び名
      </label>
      <p id={hintId} className="text-xs text-[var(--sub)]">
        家族に見える名前です(例: ママ、パパ)。既読・コメント・記録の印・メンバーの一覧で、メールアドレスの代わりに出ます。あさノート・よるノート・かざるノート・かでんノートで共通です。
      </p>
      <input
        id={inputId}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        maxLength={MAX_DISPLAY_NAME_LENGTH}
        placeholder="呼び名(任意)"
        disabled={!loaded || saving}
        aria-describedby={error ? `${hintId} ${errorId}` : hintId}
        aria-invalid={error ? true : undefined}
        className="rounded-xl bg-[var(--surface)] px-4 py-3 text-base placeholder:text-[var(--sub)]"
      />
      {error && (
        <p id={errorId} role="alert" className="rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={() => void save()}
        disabled={!loaded || saving || !changed}
        className="min-h-11 rounded-full bg-[var(--accent-strong)] py-3 text-sm font-semibold text-[var(--accent-ink)] disabled:opacity-50"
      >
        {saving ? "保存しています…" : "呼び名を保存する"}
      </button>
    </section>
  );
}
