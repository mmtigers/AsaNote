"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { useToast } from "@note/core/platform/components/Toast";
import { DraftResumeNotice, useUnsavedChangesGuard } from "@note/core/platform/components/UnsavedChanges";
import { useFormDraft } from "@note/core/platform/formDraft";
import { ActionError, focusField } from "@note/core/platform/components/FormError";
import { AppHeader } from "@/components/AppHeader";
import { RecordForm } from "@/components/RecordForm";
import { SignInPrompt } from "@/components/SignInPrompt";
import { setRecordedKind } from "@/lib/flash";
import { takePrefillDrink, takePrefillFamous } from "@/lib/prefill";
import { newDraft, validateDraftField, type DraftField, type RecordDraft } from "@/lib/record";
import { useOsake } from "@/lib/useOsake";

// 記録のシート(docs/SPEC.md §4・§5)。下に固定したバーに 左「← もどる」・右「保存する」。
// 保存すると「記録しました」と知らせて、開いていた画面に戻る(「好み」の種類は、記録したお酒の種類に切り替える)。
export default function RecordPage() {
  const router = useRouter();
  const osake = useOsake();
  const toast = useToast();
  const [draft, setDraft] = useState<RecordDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  // 入力の不足は、その欄のすぐ下に出し、その欄へ移る(#515)。
  const [fieldError, setFieldError] = useState<{ field: DraftField; message: string } | null>(null);
  // 「もう一度飲んだ」から来たら、そのお酒を選んだ状態で始める(一度だけ受け取る)。
  const [prefillId] = useState(() => takePrefillDrink());
  const [famous] = useState(() => takePrefillFamous());
  const prefilled = prefillId ? osake.drinks.find((d) => d.id === prefillId) : undefined;
  const current =
    draft ??
    (famous
      ? { ...newDraft(osake.today, famous.kind), name: famous.name, wineColor: famous.wineColor, origin: famous.origin }
      : prefilled
      ? { ...newDraft(osake.today, prefilled.kind), drinkId: prefilled.id, name: prefilled.name, wineColor: prefilled.wineColor, origin: prefilled.origin }
      : newDraft(osake.today));

  const back = () => (window.history.length > 1 ? router.back() : router.push("/"));

  // 入力途中で「← もどる」・下のタブで離れるときは確かめ、端末の「戻る」で離れても続きから再開できるよう下書きを残す(#514。写真は残せない)。
  const [initialJson, setInitialJson] = useState<string | null>(null);
  if (initialJson === null && !osake.loading && draft === null) setInitialJson(JSON.stringify(current));
  const valuesDirty = initialJson !== null && JSON.stringify(current) !== initialJson;
  const guard = useUnsavedChangesGuard(!saving && (valuesDirty || photo !== null));
  const draftKey = osake.loading || !osake.signedIn ? null : `osake:record-draft:${famous ? `famous:${famous.name}` : prefillId ? `drink:${prefillId}` : "new"}`;
  const formDraft = useFormDraft(draftKey, current, { dirty: valuesDirty, isValid: isRecordDraft, onRestore: setDraft });

  const save = async () => {
    if (saving) return;
    const problem = validateDraftField(current, osake.today);
    setFieldError(problem);
    if (problem) {
      focusField(`field-${problem.field}`);
      return;
    }
    setSaving(true);
    const saved = await osake.record(current, photo);
    setSaving(false);
    if (!saved) return;
    formDraft.clear();
    // 知らせはレイアウトの共通のトーストで出すので、どの画面に戻っても出る(#524)。
    toast("記録しました");
    setRecordedKind(saved.kind);
    back();
  };

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4 pb-4">
        {osake.loading ? (
          <SkeletonGroup>
            <Skeleton className="h-60 w-full rounded-2xl" />
          </SkeletonGroup>
        ) : !osake.signedIn ? (
          <SignInPrompt message="記録するには、ログインしてください。" />
        ) : (
          <>
            {formDraft.restored && (
              <DraftResumeNotice
                message="前回の入力途中から再開しました(写真は選び直してください)。"
                onDiscard={() => {
                  setDraft(null);
                  formDraft.clear();
                }}
              />
            )}
            <RecordForm drinks={osake.drinks} inGroup={osake.inGroup} today={osake.today} draft={current} onChange={(next) => {
              setDraft(next);
              setFieldError(null);
            }} photo={photo} onPhoto={setPhoto} fieldError={fieldError} />
          </>
        )}
      </main>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--bg)] px-4 pt-2 pb-[max(env(safe-area-inset-bottom),8px)]">
        {/* 保存の失敗は、押したボタンのすぐ上に出す(下まで入力して押しても見える。#515)。 */}
        <ActionError message={osake.error} className="mx-auto mb-2 max-w-md" />
        <div className="mx-auto grid max-w-md gap-2" style={{ gridTemplateColumns: "1fr 1.4fr" }}>
          <button type="button" onClick={() => guard.confirmLeave(back)} className="h-[52px] rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[15px] font-medium">
            ← もどる
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || !osake.signedIn}
            className="h-[52px] rounded-[12px] bg-[var(--accent-strong)] text-[15px] font-bold text-[var(--accent-ink)] disabled:opacity-50"
          >
            {saving ? "保存中…" : "保存する"}
          </button>
        </div>
      </div>
      {guard.dialog}
    </>
  );
}

function isRecordDraft(v: unknown): v is RecordDraft {
  const d = v as Partial<RecordDraft> | null;
  return !!d && typeof d.kind === "string" && typeof d.name === "string" && typeof d.tastedOn === "string" && typeof d.memo === "string" && typeof d.origin === "object" && d.origin !== null;
}
