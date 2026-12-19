"use client";

import { useId } from "react";
import type { Choice } from "@/constants/choices";

/** 選んでいない項目の見出しの横に出す文(#573)。 */
export const UNANSWERED_LABEL = "― まだ選んでいません";

/**
 * 選択肢のボタン(1つだけ選ぶ)。高齢の利用者が押しやすいよう、大きなボタンにする。
 * 選んでいるボタンをもう一度押すと、選択を外して「未入力」(null)に戻す(「しなかった」などとは区別する)。
 * 未入力の項目は、見出しの横に「― まだ選んでいません」を、見出しに近い大きさと点線の枠で出す(色だけに頼らない。#573)。
 * 読み上げでも、選択肢のまとまりの説明として「まだ選んでいません」が読まれる。
 */
export function ChoiceGroup<T extends string | boolean>({
  label,
  choices,
  value,
  onChange,
  disabled,
}: {
  label: string;
  choices: readonly Choice<T>[];
  value: T | null;
  onChange: (value: T | null) => void;
  disabled?: boolean;
}) {
  const unansweredId = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-lg font-bold">
        {label}
        {value === null && (
          <span
            id={unansweredId}
            className="ml-2 inline-block rounded-lg border border-dashed border-[var(--sub)] px-2 text-base font-normal text-[var(--sub)]"
          >
            {UNANSWERED_LABEL}
          </span>
        )}
      </legend>
      {/* 選択肢の数に合わせて列を決める(2択なら広く)。文字は、折り返すときも語の途中で切らない(auto-phrase。
          対応していないブラウザでは、ふつうの折り返し)。 */}
      <div
        role="radiogroup"
        aria-label={label}
        aria-describedby={value === null ? unansweredId : undefined}
        className={`grid gap-2 ${choices.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
        {choices.map((choice) => {
          const selected = value === choice.value;
          return (
            <button
              key={String(choice.value)}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={choice.label}
              disabled={disabled}
              onClick={() => onChange(selected ? null : choice.value)}
              className={`relative min-h-14 rounded-2xl px-1 py-3 text-base font-bold leading-tight [word-break:auto-phrase] disabled:opacity-60 ${
                selected ? "bg-[var(--accent-strong)] text-[var(--accent-ink)]" : "bg-[var(--surface-2)] text-[var(--ink)]"
              }`}
            >
              {/* 選んだボタンは、塗り色に加えて左上の ✓ でも分かるようにする(#528。色の差が分かりにくくても見分けられる)。
                  読み上げは role="radio" と aria-checked で伝わるので、✓ は読ませない。 */}
              {selected && (
                <span aria-hidden="true" data-testid="choice-check" className="absolute left-2 top-1.5 text-sm leading-none">
                  ✓
                </span>
              )}
              {choice.lines
                ? choice.lines.map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))
                : choice.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
