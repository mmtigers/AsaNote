"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { DraftResumeNotice, requestLeave, useUnsavedChangesGuard } from "@note/core/platform/components/UnsavedChanges";
import { useFormDraft } from "@note/core/platform/formDraft";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { BackHeader } from "@note/core/platform/components/BackHeader";
import { ActionError } from "@note/core/platform/components/FormError";
import { AppHeader } from "@/components/AppHeader";
import { Notebook } from "@/components/Notebook";
import { RecipeGate } from "@/components/RecipeGate";
import { ensureRecipeRow, saveRecord } from "@/lib/db/recipes";
import { imageFiles } from "@/lib/images";
import { MAX_EDIT_LENGTH, MAX_ITEM_LENGTH, MAX_NEXT_LENGTH, RATINGS, REACTIONS, planRecord, validateRecordEdits, type Rating, type Reaction, type Recipe } from "@/lib/recipes";
import { todayString } from "@/lib/today";
import { useCookbook, type Cookbook, type Person } from "@/lib/useCookbook";

/** 言葉の候補(タップすると最後の「どう変えた」に足す)。 */
const QUICK_WORDS = ["しょうゆ少なめ", "甘さ控えめ", "塩を減らした", "長めに煮た"] as const;

function MarkTable<T extends string>({
  label,
  people,
  options,
  value,
  onToggle,
}: {
  label: string;
  people: Person[];
  options: readonly { value: T; label: string }[];
  value: Record<string, T>;
  onToggle: (personId: string, option: T) => void;
}) {
  return (
    <table className="nb-table" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">
            <span className="sr-only">{label}</span>
          </th>
          {options.map((o) => (
            <th key={o.value} scope="col">
              {o.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {people.map((p) => (
          <tr key={p.id}>
            <th scope="row">{p.name}</th>
            {options.map((o) => (
              <td key={o.value}>
                <button type="button" className="nb-mark" aria-pressed={value[p.id] === o.value} aria-label={`${p.name} ${o.label}`} onClick={() => onToggle(p.id, o.value)} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function toggle<T extends string>(map: Record<string, T>, id: string, v: T): Record<string, T> {
  const next = { ...map };
  if (next[id] === v) delete next[id];
  else next[id] = v;
  return next;
}

type RecordDraftValues = {
  madeOn: string;
  version: number;
  ratings: Record<string, Rating>;
  reactions: Record<string, Reaction>;
  edits: { item: string; to: string }[];
  next: string;
};

const isRecordDraft = (v: unknown): v is RecordDraftValues => {
  const d = v as Partial<RecordDraftValues> | null;
  return !!d && typeof d.madeOn === "string" && typeof d.version === "number" && typeof d.next === "string" && Array.isArray(d.edits) && typeof d.ratings === "object" && typeof d.reactions === "object";
};

// 記録(/record?id=。docs/SPEC.md §5・G13・G14)。作った日・作った版、表に丸、変えた点、次への一言、写真。
function RecordView({ book, recipe }: { book: Cookbook; recipe: Recipe }) {
  const router = useRouter();
  const today = todayString();
  const [id] = useState(() => crypto.randomUUID());
  const [madeOn, setMadeOn] = useState(today);
  const [version, setVersion] = useState(recipe.best);
  const [ratings, setRatings] = useState<Record<string, Rating>>({});
  const [reactions, setReactions] = useState<Record<string, Reaction>>({});
  const [edits, setEdits] = useState([{ item: "", to: "" }]);
  const [next, setNext] = useState(recipe.next);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 入力途中で「やめる」「← 戻る」・下のタブで離れるときは確かめ、端末の「戻る」で離れても続きから再開できるよう下書きを残す(#514)。
  const [initial] = useState<RecordDraftValues>(() => ({ madeOn: today, version: recipe.best, ratings: {}, reactions: {}, edits: [{ item: "", to: "" }], next: recipe.next }));
  const values = useMemo<RecordDraftValues>(() => ({ madeOn, version, ratings, reactions, edits, next }), [madeOn, version, ratings, reactions, edits, next]);
  const valuesDirty = JSON.stringify(values) !== JSON.stringify(initial);
  const guard = useUnsavedChangesGuard(!saving && (valuesDirty || photo !== null));
  const setValues = (v: RecordDraftValues) => {
    setMadeOn(v.madeOn);
    setVersion(recipe.versions.some((x) => x.n === v.version) ? v.version : recipe.best);
    setRatings(v.ratings);
    setReactions(v.reactions);
    setEdits(v.edits.length > 0 ? v.edits : [{ item: "", to: "" }]);
    setNext(v.next);
  };
  const draft = useFormDraft(`gohan:record-draft:${recipe.id}`, values, { dirty: valuesDirty, isValid: isRecordDraft, onRestore: setValues });
  const backHref = `/recipe?id=${encodeURIComponent(recipe.id)}`;

  function setEdit(i: number, key: "item" | "to", value: string) {
    setEdits(edits.map((e, j) => (j === i ? { ...e, [key]: value } : e)));
  }

  async function save() {
    const problem = validateRecordEdits(edits);
    if (problem) return setError(problem);
    if (!madeOn || madeOn > today) return setError("作った日は今日までの日付にしてください");
    setSaving(true);
    setError(null);
    try {
      const recipeId = await ensureRecipeRow(recipe);
      const plan = planRecord(recipe, { version, edits, ratings });
      await saveRecord(recipeId, plan, { id, madeOn, ratings, reactions, edits, next, photo });
      draft.clear();
      router.replace(`/recipe?id=${encodeURIComponent(recipeId)}&saved=${plan.promote ? "best" : plan.newVersion ? "version" : "log"}&n=${plan.version}`);
    } catch (e) {
      console.error(e);
      reportHandledError("record/gohan-log", e);
      setError(describeErrorForUser(e, "記録の保存に失敗しました"));
      setSaving(false);
    }
  }

  return (
    <>
      {/* 戻るは画面の上にも置く(#537)。下の「やめる」も残す。 */}
      <BackHeader frame={AppHeader} title={`${recipe.name}を記録`} href={backHref} replace />
      <main className="mx-auto flex max-w-md flex-col gap-2 px-4 pt-3">
        {draft.restored && (
          <DraftResumeNotice
            message="前回の入力途中から再開しました(写真は選び直してください)。"
            onDiscard={() => {
              setValues(initial);
              draft.clear();
            }}
          />
        )}
        <Notebook label="記録表">
          <h2 className="nb-title">{recipe.name}を記録</h2>
          <label className="nb-line">
            <span>作った日</span>
            <input type="date" className="nb-input" style={{ width: "auto" }} value={madeOn} max={today} onChange={(e) => setMadeOn(e.target.value)} />
          </label>
          {recipe.versions.length > 1 && (
            <label className="nb-line">
              <span>作った版</span>
              <select className="nb-select" value={version} onChange={(e) => setVersion(Number(e.target.value))}>
                {recipe.versions.map((v) => (
                  <option key={v.n} value={v.n}>
                    v{v.n}
                    {v.n === recipe.best ? "(定番)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="nb-sub">点線の丸をタップ</p>
          <MarkTable label="大人の評価" people={book.adults} options={RATINGS} value={ratings} onToggle={(p, v) => setRatings(toggle(ratings, p, v))} />
          {book.kids.length > 0 && <MarkTable label="子どもの反応" people={book.kids} options={REACTIONS} value={reactions} onToggle={(p, v) => setReactions(toggle(reactions, p, v))} />}
          <h3 className="nb-heading">変えた点(書くと新しい版になる)</h3>
          {edits.map((e, i) => (
            <div key={i} className="grid grid-cols-[2fr_3fr] gap-x-1.5">
              <input className="nb-input" aria-label="材料" placeholder="材料" maxLength={MAX_ITEM_LENGTH} value={e.item} onChange={(ev) => setEdit(i, "item", ev.target.value)} />
              <input className="nb-input" aria-label="どう変えた" placeholder="例:大さじ1.5" maxLength={MAX_EDIT_LENGTH} value={e.to} onChange={(ev) => setEdit(i, "to", ev.target.value)} />
            </div>
          ))}
          <p>
            <button type="button" className="nb-text-button" onClick={() => setEdits([...edits, { item: "", to: "" }])}>
              ＋ もう1つ
            </button>
          </p>
          <div className="flex flex-wrap gap-x-1.5">
            {QUICK_WORDS.map((w) => (
              <button
                key={w}
                type="button"
                className="nb-chip"
                onClick={() => {
                  const i = edits.length - 1;
                  const current = edits[i]?.to ?? "";
                  setEdit(i, "to", current ? `${current}、${w}` : w);
                }}
              >
                {w}
              </button>
            ))}
          </div>
          <h3 className="nb-heading">次への一言</h3>
          <input className="nb-input" aria-label="次への一言" placeholder="次に試すこと" maxLength={MAX_NEXT_LENGTH} value={next} onChange={(e) => setNext(e.target.value)} />
          <p>
            <label className="nb-file">
              📷 写真を貼る(撮りたいときだけ)
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const file = imageFiles(e.target.files)[0] ?? null;
                  setPhoto(file);
                  if (photoUrl) URL.revokeObjectURL(photoUrl);
                  setPhotoUrl(file ? URL.createObjectURL(file) : null);
                }}
              />
            </label>
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element -- 端末で選んだ写真の確認用(blob URL) */}
          {photoUrl && <img src={photoUrl} alt="選んだ写真" className="w-full rounded" />}
          {/* 保存の失敗・入力の不足は、押したボタンのすぐ上に出す(#515)。 */}
          <ActionError message={error} />
          <button type="button" className="nb-button" disabled={saving} onClick={() => void save()}>
            {saving ? "記録しています…" : "記録する"}
          </button>
          <p className="text-center">
            <Link
              href={backHref}
              replace
              onNavigate={(e) => {
                if (requestLeave(() => router.replace(backHref))) e.preventDefault();
              }}
              className="nb-link"
            >
              やめる
            </Link>
          </p>
        </Notebook>
      </main>
      {guard.dialog}
    </>
  );
}

function RecordPageContent() {
  const id = useSearchParams().get("id") ?? "";
  const book = useCookbook();
  const recipe = book.recipes.find((r) => r.id === id);
  return <RecipeGate book={book} recipe={recipe}>{(r) => <RecordView key={r.id} book={book} recipe={r} />}</RecipeGate>;
}

export default function RecordPage() {
  return (
    <Suspense fallback={null}>
      <RecordPageContent />
    </Suspense>
  );
}
