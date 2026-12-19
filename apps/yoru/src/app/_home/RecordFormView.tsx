"use client";

import { useMemo, type ReactNode } from "react";
import {
  DINNER_ATE_WHY_TAGS,
  DINNER_OPTIONS,
  DINNER_WHY_TAGS,
  EFFECT_OPTIONS,
  MEMO_MAX_LENGTH,
  MILESTONES,
  OUTCOME_OPTIONS,
  TAG_FIELDS,
  isRoughOutcome,
  type TagField,
} from "@/constants/choices";
import { ChildName } from "@note/core/family/components/ChildName";
import { formatDateLabel } from "@note/core/platform/date";
import { ActionError } from "@note/core/platform/components/FormError";
import { useToast } from "@note/core/platform/components/Toast";
import type { LocalRecord } from "@/lib/db/localDb";
import { useRecordPhotos } from "@/lib/db/photos";
import { buildRecordPreview } from "@/lib/recordPreview";
import { countTagUsage, rankTagOptions } from "@/lib/tagOptions";
import { collectMilestoneHistory, rankTimeCandidates, timeMenuOptions } from "@/lib/timeCandidates";
import { carryOverFromPrevious, type FormState } from "./formState";
import { BandRow } from "./BandRow";
import { MilestoneRow } from "./MilestoneRow";
import { PhotoStrip } from "./PhotoStrip";
import { TagChips } from "./TagChips";

interface RecordFormViewProps {
  form: FormState;
  onChange: (patch: Partial<FormState>) => void;
  /** 選択肢・時刻候補を使用頻度順にするための、自分の過去の記録(この子の分)。 */
  history: LocalRecord[];
  /** 前日の記録。あれば「前日と同じにする」を出す。 */
  yesterday: LocalRecord | null;
  childName: string | null;
  /** 記録の日付が今日か。様子の見出しを「今夜は」/「この日の夜は」で変える(#567)。 */
  isToday: boolean;
  childAvatarUrl?: string | null;
  /** フォームを開いた時点で既にあった(保存済みの記録の)写真の id。 */
  initialPhotoIds?: readonly string[];
  saving: boolean;
  error: string | null;
  onSave: () => void;
  onBack: () => void;
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
      <h2 className="mb-3 text-[15px] font-bold">
        {title}
        {hint && <span className="ml-1.5 text-[12px] font-normal text-[var(--sub)]">{hint}</span>}
      </h2>
      {children}
    </section>
  );
}

function SubLabel({ children }: { children: ReactNode }) {
  return <p className="mb-1.5 mt-3 text-xs text-[var(--sub)] first:mt-0">{children}</p>;
}

export function RecordFormView({
  form,
  onChange,
  history,
  yesterday,
  childName,
  isToday,
  childAvatarUrl,
  initialPhotoIds = [],
  saving,
  error,
  onSave,
  onBack,
}: RecordFormViewProps) {
  const photos = useRecordPhotos(form.id);
  const showToast = useToast();

  // 時刻で選ぶ節目(夕食)の候補ボタン。時間帯で選ぶ節目には要らない。
  const dinnerMilestone = MILESTONES.find((m) => m.key === "dinner");
  const dinnerCandidates = useMemo(
    () =>
      dinnerMilestone
        ? rankTimeCandidates(dinnerMilestone.candidates, collectMilestoneHistory(history, "dinner"))
        : [],
    [history, dinnerMilestone]
  );

  // タグの並びは「使用回数の多い順」。フォームだけにある(まだ保存していない)追加タグも出す。
  const optionsByField = useMemo(() => {
    const out = {} as Record<TagField, string[]>;
    for (const field of Object.keys(TAG_FIELDS) as TagField[]) {
      if (field === "dinnerWhy") {
        // 夕食の理由は、「食べた」と「少し・食べず」で選択肢が違う。追加タグも同じ側の記録だけから数える。
        const ate = form.dinner === "ate";
        out[field] = rankTagOptions(
          ate ? DINNER_ATE_WHY_TAGS : DINNER_WHY_TAGS,
          countTagUsage(history.filter((r) => (r.dinner === "ate") === ate), (r) => r.dinnerWhy),
          form.dinnerWhy
        );
        continue;
      }
      out[field] = rankTagOptions(
        TAG_FIELDS[field],
        countTagUsage(history, (r) => r[field]),
        form[field]
      );
    }
    return out;
  }, [history, form]);

  function toggle(field: TagField, tag: string) {
    const current = form[field];
    onChange({ [field]: current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag] } as Partial<FormState>);
  }
  function add(field: TagField, tag: string) {
    if (!form[field].includes(tag)) onChange({ [field]: [...form[field], tag] } as Partial<FormState>);
  }
  const chips = (field: TagField, withAdd = true) => (
    <TagChips
      options={optionsByField[field]}
      selected={form[field]}
      onToggle={(tag) => toggle(field, tag)}
      onAdd={withAdd ? (tag) => add(field, tag) : undefined}
    />
  );

  const rough = isRoughOutcome(form.outcome);
  // 夜の記録なので「今夜は」。過去の日を開いたときは「この日の夜は」(#567。ホームのボタンの言葉と合わせる)。
  const outcomeTitle = isToday ? "今夜はどうだった?" : "この日の夜はどうだった?";
  const preview = buildRecordPreview({ ...form, photoCount: (photos ?? []).filter((p) => !form.removedPhotoIds?.includes(p.id)).length });

  // 前日の値は、まだ入れていない節目・自由時間にだけ入れる(入力済みは残す。#566)。
  function carryOverFromYesterday() {
    if (!yesterday) return;
    const patch = carryOverFromPrevious(form, yesterday);
    if (patch) onChange(patch);
    else showToast("入力済みの項目はそのままにしました");
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pb-38 pt-4">
      <header className="flex items-center justify-between gap-2">
        {/* 戻るは、あさノートの記録の画面と同じ形(枠付きの丸いボタン。押せる高さ 44px。#527・#537)。 */}
        <button type="button" onClick={onBack} className="flex-none inline-flex min-h-11 items-center rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--sub)]">
          ← もどる
        </button>
        <h1 className="text-center text-base font-bold">
          {formatDateLabel(form.recordDate)}のきろく
          {childName && <ChildName className="ml-1.5 text-xs font-normal text-[var(--sub)]" name={childName} url={childAvatarUrl} size={16} />}
        </h1>
        <span className="w-12" aria-hidden />
      </header>

      <Section title={outcomeTitle}>
        <div className="grid grid-cols-3 gap-2">
          {OUTCOME_OPTIONS.map((o) => {
            const on = form.outcome === o.value;
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ outcome: on ? null : o.value })}
                className={`flex flex-col items-center gap-1 rounded-2xl border-2 py-3 text-[13px] font-bold ${
                  on ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--line)] bg-[var(--surface)]"
                }`}
              >
                <span className="text-2xl">{o.emoji}</span>
                {o.shortLabel}
              </button>
            );
          })}
        </div>
      </Section>

      {yesterday && (
        <div className="flex items-center justify-between px-0.5 text-xs text-[var(--sub)]">
          <span>前日の時刻・自由時間を、まだ入れていない項目に入れます</span>
          <button
            type="button"
            onClick={carryOverFromYesterday}
            className="flex-none rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 font-bold text-[var(--accent-text)]"
          >
            前日と同じにする
          </button>
        </div>
      )}

      <Section title="⏰ 節目の時刻" hint="だいたいでOK・近いものをタップ">
        {MILESTONES.map((m) => {
          const setTime = (value: string | undefined) => {
            const times = { ...form.times };
            if (value) times[m.key] = value;
            else delete times[m.key];
            onChange({ times });
          };
          return "bands" in m ? (
            <BandRow
              key={m.key}
              label={m.label}
              value={form.times[m.key]}
              bands={m.bands}
              menu={"menu" in m ? timeMenuOptions(m.menu.from, m.menu.to, m.menu.step) : undefined}
              onChange={setTime}
            />
          ) : (
            <MilestoneRow
              key={m.key}
              label={m.label}
              value={form.times[m.key]}
              candidates={dinnerCandidates.length > 0 ? dinnerCandidates : m.candidates}
              menu={timeMenuOptions(m.from, m.to, m.step)}
              onChange={setTime}
            />
          );
        })}
      </Section>

      <Section title="🍚 夕食">
        <TagChips
          segmented
          options={DINNER_OPTIONS.map((d) => d.label)}
          selected={DINNER_OPTIONS.filter((d) => d.value === form.dinner).map((d) => d.label)}
          onToggle={(label) => {
            const value = DINNER_OPTIONS.find((d) => d.label === label)?.value ?? null;
            const next = form.dinner === value ? null : value;
            // 理由の選択肢は「食べた」と「少し・食べず」で違うので、側が変わるときは選びなおす。
            const sideChanged = (form.dinner === "ate") !== (next === "ate") || (form.dinner === null) !== (next === null);
            onChange({ dinner: next, ...(sideChanged ? { dinnerWhy: [] } : {}) });
          }}
        />
        {form.dinner && (
          <>
            <SubLabel>理由</SubLabel>
            {chips("dinnerWhy")}
          </>
        )}
      </Section>

      <Section title="📺 自由時間">
        <SubLabel>自由時間にしたこと</SubLabel>
        {chips("free")}
        <SubLabel>友達</SubLabel>
        {chips("friend")}
      </Section>

      {rough && (
        <Section title="🌩 荒れたときのこと">
          <SubLabel>きっかけ</SubLabel>
          {chips("trigger")}
          <SubLabel>行動</SubLabel>
          {chips("behavior")}
          <SubLabel>親の対応</SubLabel>
          {chips("response")}
          <SubLabel>効いた?</SubLabel>
          <TagChips
            segmented
            options={EFFECT_OPTIONS.map((e) => e.label)}
            selected={EFFECT_OPTIONS.filter((e) => e.value === form.responseEffect).map((e) => e.label)}
            onToggle={(label) => {
              const value = EFFECT_OPTIONS.find((e) => e.label === label)?.value ?? null;
              onChange({ responseEffect: form.responseEffect === value ? null : value });
            }}
          />
        </Section>
      )}

      <Section title="🩺 からだ">{chips("body")}</Section>

      <Section title="📝 メモ" hint="よかったこと・明日の予定なども、ここにまとめて">
        <textarea
          aria-label="メモ"
          value={form.memo}
          maxLength={MEMO_MAX_LENGTH}
          onChange={(e) => onChange({ memo: e.target.value })}
          placeholder="自由に書けます(例: 友達を家に呼べた / 明日は公園で友達と約束)"
          className="min-h-24 w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 text-base"
        />
        <p className="mb-3 mt-0.5 text-right text-[12px] text-[var(--sub)]">
          {form.memo.length}/{MEMO_MAX_LENGTH}
        </p>
        <PhotoStrip
          recordId={form.id}
          keepIds={initialPhotoIds}
          removedIds={form.removedPhotoIds ?? []}
          onRemovedChange={(ids) => onChange({ removedPhotoIds: ids })}
        />
      </Section>


      <Section title="記録プレビュー">
        <p className="rounded-2xl bg-[var(--surface-2)] p-3 text-sm leading-relaxed">
          {preview ?? "今夜の様子を選ぶと、選んだ内容から文章を作ってここに表示します。"}
        </p>
      </Section>

      <div className="fixed inset-x-0 bottom-[calc(7rem+env(safe-area-inset-bottom))] z-30 px-4">
        <div className="mx-auto max-w-md">
          {/* 保存の失敗は、押したボタンのすぐ上に出す(下まで入力して押しても見える。#515)。 */}
          <ActionError message={error} className="mb-2 shadow-lg" />
          <button
            type="button"
            disabled={!form.outcome || saving}
            onClick={onSave}
            className="w-full rounded-full bg-[var(--accent-strong)] py-3.5 text-[15px] font-bold text-[var(--accent-ink)] shadow-lg disabled:opacity-40"
          >
            ✓ この日の記録を保存する
          </button>
          {!form.outcome && (
            <p className="mt-1 text-center text-xs text-[var(--sub)]">「{outcomeTitle}」を選ぶと保存できます</p>
          )}
        </div>
      </div>
    </main>
  );
}
