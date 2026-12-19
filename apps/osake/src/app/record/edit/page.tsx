"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { ActionError, focusField } from "@note/core/platform/components/FormError";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { useToast } from "@note/core/platform/components/Toast";
import { DraftResumeNotice, useUnsavedChangesGuard } from "@note/core/platform/components/UnsavedChanges";
import { useFormDraft } from "@note/core/platform/formDraft";
import { AppHeader } from "@/components/AppHeader";
import { RecordForm } from "@/components/RecordForm";
import { SignInPrompt } from "@/components/SignInPrompt";
import { signedPhotoUrls } from "@/lib/db/drinks";
import { draftFromTasting, isRecordDraft, validateEditDraftField, type DraftField, type RecordDraft } from "@/lib/record";
import { useOsake, type PhotoChange } from "@/lib/useOsake";

// 記録を直す画面(/record/edit?id=<記録の id>。#599)。記録の画面と同じ入力を、その記録の内容が入った状態で開く。
// 直せるのは自分の記録だけ。お酒の名前・種類・ワインの色・産地は、そのお酒を登録した本人のときだけ直せる。
// 下に固定したバーに 左「← もどる」・右「直す」。直したら、開いていた画面(お酒の画面)に戻る。
function EditRecordContent() {
  const router = useRouter();
  const id = useSearchParams().get("id") ?? "";
  const osake = useOsake();
  const toast = useToast();
  const tasting = osake.tastings.find((t) => t.id === id) ?? null;
  const drink = tasting ? (osake.drinks.find((d) => d.id === tasting.drinkId) ?? null) : null;
  const editable = !!tasting && !!drink && tasting.createdBy === osake.me;
  const canEditDrink = editable && drink.createdBy === osake.me;

  const [draft, setDraft] = useState<RecordDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [fieldError, setFieldError] = useState<{ field: DraftField; message: string } | null>(null);
  const initial = editable ? draftFromTasting(drink, tasting) : null;
  const current = draft ?? initial;

  // 今の写真を表示する(期限つきの URL)。
  const photoPath = tasting?.photoPath ?? null;
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!photoPath) return;
    let cancelled = false;
    signedPhotoUrls([photoPath]).then(
      (map) => {
        if (!cancelled) setPhotoUrl(map.get(photoPath) ?? null);
      },
      (e: unknown) => {
        console.error(e);
        reportHandledError("osake/photo-urls", e);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [photoPath]);

  const back = () => (window.history.length > 1 ? router.back() : router.push(drink ? `/drink/${drink.id}` : "/log"));

  // 入力途中で離れるときは確かめ、端末の「戻る」で離れても続きから再開できるよう下書きを残す(#514。写真は残せない)。
  const valuesDirty = !!initial && !!current && JSON.stringify(current) !== JSON.stringify(initial);
  const guard = useUnsavedChangesGuard(!saving && (valuesDirty || photo !== null || removePhoto));
  const draftKey = osake.loading || !osake.signedIn || !editable ? null : `osake:edit-draft:${id}`;
  const formDraft = useFormDraft(draftKey, current, { dirty: valuesDirty, isValid: isRecordDraft, onRestore: setDraft });

  const save = async () => {
    if (saving || !current || !editable) return;
    const problem = validateEditDraftField(current, osake.today, canEditDrink);
    setFieldError(problem);
    if (problem) {
      focusField(`field-${problem.field}`);
      return;
    }
    setSaving(true);
    const change: PhotoChange = photo ? { type: "replace", file: photo } : removePhoto ? { type: "remove" } : { type: "keep" };
    const ok = await osake.updateTasting(id, current, change);
    setSaving(false);
    if (!ok) return;
    formDraft.clear();
    toast("記録を直しました");
    back();
  };

  return (
    <>
      <AppHeader>
        <p className="text-[15px] font-bold">記録を直す</p>
      </AppHeader>
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4 pb-32">
        {osake.loading ? (
          <SkeletonGroup>
            <Skeleton className="h-60 w-full rounded-2xl" />
          </SkeletonGroup>
        ) : !osake.signedIn ? (
          <SignInPrompt message="記録を直すには、ログインしてください。" />
        ) : !editable || !current ? (
          <p className="py-10 text-center text-sm text-[var(--sub)]">
            {tasting ? "この記録は、付けた人だけが直せます。" : "この記録は見つかりませんでした。"}
          </p>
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
            <RecordForm
              drinks={osake.drinks}
              inGroup={osake.inGroup}
              today={osake.today}
              draft={current}
              onChange={(next) => {
                setDraft(next);
                setFieldError(null);
              }}
              photo={photo}
              onPhoto={setPhoto}
              fieldError={fieldError}
              edit={{
                drink,
                canEditDrink,
                photoUrl: photoPath ? photoUrl : null,
                hasPhoto: !!photoPath,
                removePhoto,
                onRemovePhoto: setRemovePhoto,
              }}
            />
          </>
        )}
      </main>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--bg)] px-4 pt-2 pb-[max(env(safe-area-inset-bottom),8px)]">
        <ActionError message={osake.error} className="mx-auto mb-2 max-w-md" />
        <div className="mx-auto grid max-w-md gap-2" style={{ gridTemplateColumns: "1fr 1.4fr" }}>
          <button type="button" onClick={() => guard.confirmLeave(back)} className="h-[52px] rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[15px] font-medium">
            ← もどる
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || !editable}
            className="h-[52px] rounded-[12px] bg-[var(--accent-strong)] text-[15px] font-bold text-[var(--accent-ink)] disabled:opacity-50"
          >
            {saving ? "保存中…" : "直す"}
          </button>
        </div>
      </div>
      {guard.dialog}
    </>
  );
}

export default function EditRecordPage() {
  return (
    <Suspense
      fallback={
        <>
          <AppHeader />
          <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4">
            <SkeletonGroup>
              <Skeleton className="h-60 w-full rounded-2xl" />
            </SkeletonGroup>
          </main>
        </>
      }
    >
      <EditRecordContent />
    </Suspense>
  );
}
