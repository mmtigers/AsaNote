"use client";

import { MAX_LINK_TITLE_LENGTH, MAX_URL_LENGTH } from "@/lib/db/media";
import type { LinkDraft } from "@/lib/saveDreamMedia";

const INPUT = "w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-base";

/**
 * 足す・直す画面のリンクの欄(docs/SPEC.md §8)。1件ごとに URL とタイトル(任意)を入れる。
 * 「＋ リンクを足す」で行を足し、上限に達したら隠す。リンク先の中身は取りにいかない。
 */
export function LinkFields({
  links,
  max,
  disabled,
  onChange,
}: {
  links: readonly LinkDraft[];
  max: number;
  disabled: boolean;
  onChange: (links: LinkDraft[]) => void;
}) {
  function patch(index: number, value: Partial<LinkDraft>) {
    onChange(links.map((link, i) => (i === index ? { ...link, ...value } : link)));
  }
  return (
    <div className="flex flex-col gap-2">
      {links.map((link, index) => (
        <div key={link.id ?? link.localKey ?? `row-${index}`} className="flex items-start gap-2 rounded-xl bg-[var(--surface-2)] p-2">
          <span className="pt-2 text-sm" aria-hidden="true">
            🔗
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <input
              type="url"
              inputMode="url"
              aria-label={`リンク${index + 1}の URL`}
              placeholder="https://"
              maxLength={MAX_URL_LENGTH}
              value={link.url}
              disabled={disabled}
              onChange={(e) => patch(index, { url: e.target.value })}
              className={INPUT}
            />
            <input
              type="text"
              aria-label={`リンク${index + 1}のタイトル`}
              placeholder="タイトル(なくてもOK)"
              maxLength={MAX_LINK_TITLE_LENGTH}
              value={link.title}
              disabled={disabled}
              onChange={(e) => patch(index, { title: e.target.value })}
              className={INPUT}
            />
          </div>
          <button
            type="button"
            aria-label={`リンク${index + 1}を外す`}
            disabled={disabled}
            onClick={() => onChange(links.filter((_, i) => i !== index))}
            className="flex-none p-2 text-sm text-[var(--sub)] disabled:opacity-60"
          >
            ×
          </button>
        </div>
      ))}
      {links.length < max && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange([...links, { localKey: crypto.randomUUID(), url: "", title: "" }])}
          className="self-start rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-[13px] font-bold text-[var(--sub)] disabled:opacity-60"
        >
          ＋ リンクを足す
        </button>
      )}
    </div>
  );
}
