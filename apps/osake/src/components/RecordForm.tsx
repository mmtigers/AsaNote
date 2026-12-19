"use client";

import { useMemo, useState } from "react";
import { ChoiceRow } from "@/components/ChoiceRow";
import {
  AXIS,
  BODY,
  CUPS_LABEL,
  KINDS,
  KIND_ICON,
  KIND_LABEL,
  RATING_LABEL,
  SCENES,
  SCENE_LABEL,
  STEPS,
  WINE_COLORS,
  WINE_COLOR_LABEL,
  type Cups,
  type Kind,
  type Rating,
  type Scene,
  type Step,
  type WineColor,
} from "@/lib/kinds";
import { OriginPicker } from "@/components/OriginPicker";
import { originText } from "@/lib/origins";
import { FieldError } from "@note/core/platform/components/FormError";
import { MAX_MEMO_LENGTH, MAX_NAME_LENGTH, nameCandidates, originFor, type DraftField, type RecordDraft } from "@/lib/record";
import type { Drink } from "@/lib/types";

// 記録の入力(SPEC §4)。名前を入れると、登録済みのお酒が候補に出る。選ぶとそのお酒に記録を足す。
export function RecordForm({
  drinks,
  inGroup,
  today,
  draft,
  onChange,
  photo,
  onPhoto,
  fieldError = null,
}: {
  drinks: readonly Drink[];
  inGroup: boolean;
  today: string;
  draft: RecordDraft;
  onChange: (draft: RecordDraft) => void;
  photo: File | null;
  onPhoto: (file: File | null) => void;
  /** 入力の不足・誤り(その欄のすぐ下に出す。#515)。 */
  fieldError?: { field: DraftField; message: string } | null;
}) {
  const errorOf = (field: DraftField) => (fieldError?.field === field ? <FieldError id={`${field}-error`} message={fieldError.message} /> : null);
  const describedBy = (field: DraftField) => (fieldError?.field === field ? `${field}-error` : undefined);
  const [typed, setTyped] = useState(draft.name);
  const picked = draft.drinkId ? drinks.find((d) => d.id === draft.drinkId) ?? null : null;
  const set = (patch: Partial<RecordDraft>) => onChange({ ...draft, ...patch });
  const candidates = useMemo(() => (picked ? [] : nameCandidates(drinks, typed, draft.kind)), [drinks, typed, draft.kind, picked]);
  const kind = draft.kind;
  const axis = AXIS[kind];

  const pickDrink = (d: Drink) => {
    setTyped(d.name);
    set({ drinkId: d.id, kind: d.kind, name: d.name, wineColor: d.wineColor, origin: d.origin });
  };
  const unpick = () => set({ drinkId: null });

  return (
    <div className="flex flex-col gap-5">
      <section id="field-name" tabIndex={-1} className="flex flex-col gap-2">
        <label htmlFor="drink-name" className="text-sm font-bold">お酒の名前 <span className="text-xs font-normal text-[var(--accent-text)]">必須</span></label>
        {picked ? (
          <div className="flex items-center gap-2 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5">
            <span aria-hidden>{KIND_ICON[picked.kind]}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{picked.name}</p>
              <p className="truncate text-[13px] text-[var(--sub)]">
                {KIND_LABEL[picked.kind]}
                {originText(picked.origin) && `・${originText(picked.origin)}`}・記録を足します
              </p>
            </div>
            <button type="button" onClick={unpick} className="min-h-11 flex-none rounded-[10px] border border-[var(--line)] px-3 text-[13px]">
              変える
            </button>
          </div>
        ) : (
          <>
            <input
              id="drink-name"
              value={typed}
              aria-describedby={describedBy("name")}
              maxLength={MAX_NAME_LENGTH}
              onChange={(e) => {
                setTyped(e.target.value);
                set({ name: e.target.value });
              }}
              placeholder="ラベルの名前をだいたいで"
              autoComplete="off"
              className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] px-3 py-3 text-base"
            />
            {candidates.length > 0 && (
              <ul className="overflow-hidden rounded-[12px] border border-[var(--line)] bg-[var(--surface)]" aria-label="登録済みのお酒">
                {candidates.map((d) => (
                  <li key={d.id}>
                    <button type="button" onClick={() => pickDrink(d)} className="flex w-full items-center gap-2 border-b border-[var(--line)] px-3 py-2.5 text-left last:border-b-0">
                      <span aria-hidden>{KIND_ICON[d.kind]}</span>
                      <span className="min-w-0 flex-1 truncate">{d.name}</span>
                      <span className="flex-none text-[13px] text-[var(--sub)]">{KIND_LABEL[d.kind]}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {typed.trim() && candidates.length > 0 && (
              <p className="text-[13px] text-[var(--sub)]">候補にないときは、そのまま下へ進むと「{typed.trim()}」を新しく登録します。</p>
            )}
          </>
        )}
        {errorOf("name")}
      </section>

      {!picked && (
        <>
          <section className="flex flex-col gap-2">
            <p className="text-sm font-bold">種類</p>
            <ChoiceRow<Kind>
              label="種類"
              value={kind}
              columns={4}
              options={KINDS.map((k) => ({ value: k, label: <><span aria-hidden>{KIND_ICON[k]}</span><span>{KIND_LABEL[k]}</span></> }))}
              onChange={(k) => set({ kind: k, wineColor: k === "wine" ? draft.wineColor : null, origin: originFor(k, draft.origin) })}
            />
          </section>
          {kind === "wine" && (
            <section className="flex flex-col gap-2">
              <p className="text-sm font-bold">ワインの色 <span className="text-xs font-normal text-[var(--sub)]">任意</span></p>
              <ChoiceRow<WineColor>
                label="ワインの色"
                value={draft.wineColor}
                options={WINE_COLORS.map((c) => ({ value: c, label: WINE_COLOR_LABEL[c] }))}
                onChange={(c) => set({ wineColor: draft.wineColor === c ? null : c })}
              />
            </section>
          )}
          <OriginPicker kind={kind} origin={draft.origin} onChange={(origin) => set({ origin })} />
        </>
      )}

      <section id="field-tastedOn" tabIndex={-1} className="flex flex-col gap-2">
        <label htmlFor="tasted-on" className="text-sm font-bold">飲んだ日</label>
        <input
          id="tasted-on"
          type="date"
          value={draft.tastedOn}
          max={today}
          aria-describedby={describedBy("tastedOn")}
          onChange={(e) => set({ tastedOn: e.target.value })}
          className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] px-3 py-3 text-base"
        />
        {errorOf("tastedOn")}
      </section>

      <section id="field-rating" tabIndex={-1} className="flex flex-col gap-2">
        <p className="text-sm font-bold">どうだった? <span className="text-xs font-normal text-[var(--accent-text)]">必須</span></p>
        <ChoiceRow<Rating>
          label="どうだった?"
          value={draft.rating}
          options={([1, 2, 3] as const).map((r) => ({ value: r, label: RATING_LABEL[r] }))}
          onChange={(r) => set({ rating: r })}
        />
        {errorOf("rating")}
      </section>

      <section id="field-body" tabIndex={-1} className="flex flex-col gap-2">
        <p className="text-sm font-bold">{BODY.question} <span className="text-xs font-normal text-[var(--accent-text)]">必須</span></p>
        <ChoiceRow<Step>
          label={BODY.question}
          value={draft.body}
          grow
          options={STEPS.map((s) => ({ value: s, label: BODY.steps[s - 1] }))}
          onChange={(s) => set({ body: s })}
        />
        {errorOf("body")}
      </section>

      <section id="field-axis" tabIndex={-1} className="flex flex-col gap-2">
        <p className="text-sm font-bold">{axis.question} <span className="text-xs font-normal text-[var(--accent-text)]">必須</span></p>
        <ChoiceRow<Step>
          label={axis.question}
          value={draft.axis}
          grow
          options={STEPS.map((s) => ({ value: s, label: axis.steps[s - 1] }))}
          onChange={(s) => set({ axis: s })}
        />
        {errorOf("axis")}
      </section>

      <section className="flex flex-col gap-2">
        <p className="text-sm font-bold">どれくらい飲んだ?</p>
        <ChoiceRow<Cups>
          label="どれくらい飲んだ?"
          value={draft.cups}
          options={([1, 2, 3] as const).map((c) => ({ value: c, label: CUPS_LABEL[c] }))}
          onChange={(c) => set({ cups: c })}
        />
      </section>

      <section className="flex flex-col gap-2">
        <p className="text-sm font-bold">どこで</p>
        <ChoiceRow<Scene>
          label="どこで"
          value={draft.scene}
          columns={2}
          options={SCENES.map((s) => ({ value: s, label: SCENE_LABEL[s] }))}
          onChange={(s) => set({ scene: s })}
        />
      </section>

      <section className="flex flex-col gap-2">
        <label htmlFor="label-photo" className="text-sm font-bold">ラベルの写真 <span className="text-xs font-normal text-[var(--sub)]">任意</span></label>
        <input id="label-photo" type="file" accept="image/*" onChange={(e) => onPhoto(e.target.files?.[0] ?? null)} className="text-sm" />
        {photo && (
          <p className="text-xs text-[var(--sub)]">
            {photo.name} <button type="button" onClick={() => onPhoto(null)} className="underline">とりやめる</button>
          </p>
        )}
      </section>
      <section id="field-memo" tabIndex={-1} className="flex flex-col gap-2">
        <label htmlFor="memo" className="text-sm font-bold">ひとこと <span className="text-xs font-normal text-[var(--sub)]">任意</span></label>
        <textarea
          id="memo"
          value={draft.memo}
          maxLength={MAX_MEMO_LENGTH}
          aria-describedby={describedBy("memo")}
          onChange={(e) => set({ memo: e.target.value })}
          rows={3}
          className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] px-3 py-3 text-base"
        />
        {errorOf("memo")}
      </section>

      {inGroup && !picked && (
        <label className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] px-3 py-3">
          <span>
            <span className="block text-sm font-bold">家族にも見せる</span>
            <span className="block text-[13px] text-[var(--sub)]">見せたお酒には、家族も自分の評価を残せます</span>
          </span>
          <input type="checkbox" checked={draft.shared} onChange={(e) => set({ shared: e.target.checked })} className="h-6 w-6 accent-[var(--accent)]" />
        </label>
      )}
    </div>
  );
}
