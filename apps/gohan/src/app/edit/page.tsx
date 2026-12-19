"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { useToast } from "@note/core/platform/components/Toast";
import { BackHeader } from "@note/core/platform/components/BackHeader";
import { ActionError } from "@note/core/platform/components/FormError";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { DraftResumeNotice, useUnsavedChangesGuard } from "@note/core/platform/components/UnsavedChanges";
import { useFormDraft } from "@note/core/platform/formDraft";
import { AppHeader } from "@/components/AppHeader";
import { Notebook } from "@/components/Notebook";
import { RecipeGate } from "@/components/RecipeGate";
import { SignInPrompt } from "@/components/SignInPrompt";
import { addShots, createRecipe, deleteRecipe, ensureRecipeRow, removeShot, setHidden, updateRecipe } from "@/lib/db/recipes";
import { deleteRecipeMessage } from "@/lib/deleteMessages";
import { imageFiles } from "@/lib/images";
import {
  CATEGORIES,
  MAX_BODY_LENGTH,
  MAX_NAME_LENGTH,
  MAX_SHOTS,
  MAX_SOURCE_LENGTH,
  nextNo,
  validateRecipeInput,
  type Category,
  type Recipe,
  type RecipeInput,
  type Shot,
} from "@/lib/recipes";
import { useCookbook, type Cookbook } from "@/lib/useCookbook";
import { usePhotoUrls } from "@/lib/usePhotoUrls";

interface Pending {
  key: string;
  file: File;
  url: string;
}

// レシピを直す・ふやす(/edit?id= で直す、/edit で足す。/edit?name= で料理名を入れて始める。docs/SPEC.md §5・G22)。
// 手書きノート風。スクショは1品10枚まで(貼り付けもできる)。直すときは「図鑑から隠す」「このレシピを消す」(確認のダイアログを出す)。
function EditView({ book, recipe, initialName }: { book: Cookbook; recipe: Recipe | null; initialName: string }) {
  const router = useRouter();
  const toast = useToast();
  const [initialInput] = useState<RecipeInput>(() => ({
    name: recipe?.name ?? initialName,
    category: recipe?.category ?? "main",
    body: recipe?.body ?? "",
    url: recipe?.url ?? "",
    source: recipe?.source ?? "",
  }));
  const [input, setInput] = useState<RecipeInput>(initialInput);
  const [removed, setRemoved] = useState<Shot[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newId] = useState(() => crypto.randomUUID());
  const kept = (recipe?.shots ?? []).filter((s) => !removed.some((r) => r.id === s.id));
  const urls = usePhotoUrls(kept.map((s) => s.path));
  const count = kept.length + pending.length;

  // 入力途中で「← もどる」・下のタブで離れるときは確かめ、端末の「戻る」で離れても続きから再開できるよう下書きを残す(#514)。
  const inputDirty = JSON.stringify(input) !== JSON.stringify(initialInput);
  const guard = useUnsavedChangesGuard(!saving && (inputDirty || removed.length > 0 || pending.length > 0));
  const draft = useFormDraft(`gohan:edit-draft:${recipe?.id ?? "new"}`, input, { dirty: inputDirty, isValid: isRecipeInput, onRestore: setInput });

  const set = <K extends keyof RecipeInput>(key: K, value: RecipeInput[K]) => setInput((prev) => ({ ...prev, [key]: value }));

  function addFiles(files: File[]) {
    const images = imageFiles(files);
    if (images.length === 0) return false;
    const room = MAX_SHOTS - count;
    if (images.length > room) setError(`スクショは1品${MAX_SHOTS}枚までです`);
    const take = images.slice(0, Math.max(0, room)).map((file) => ({ key: crypto.randomUUID(), file, url: URL.createObjectURL(file) }));
    setPending((prev) => [...prev, ...take]);
    return true;
  }

  // 画像の貼り付け(スクショをコピーして、この画面で貼る)。
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      if (e.clipboardData && imageFiles(e.clipboardData.files).length > 0) {
        e.preventDefault();
        addFiles(Array.from(e.clipboardData.files));
      }
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  });

  // done は、済んだことを知らせる文(共通のトースト。移った先の画面でも出る。#524)。
  async function run(action: () => Promise<string | null>, where: string, done: string) {
    setSaving(true);
    setError(null);
    try {
      const go = await action();
      await book.reload();
      toast(done);
      if (go) router.replace(go);
      else setSaving(false);
    } catch (e) {
      console.error(e);
      reportHandledError(`edit/${where}`, e);
      setError(describeErrorForUser(e, "保存に失敗しました"));
      setSaving(false);
    }
  }

  function save() {
    const problem = validateRecipeInput(input);
    if (problem) return setError(problem);
    void run(async () => {
      let id: string;
      if (recipe) {
        id = await ensureRecipeRow(recipe);
        await updateRecipe(id, input);
      } else {
        id = newId;
        await createRecipe(id, nextNo(book.recipes), input);
      }
      for (const s of removed) await removeShot(s);
      await addShots(id, kept.length, pending.map((p) => p.file));
      draft.clear();
      return `/recipe?id=${encodeURIComponent(id)}`;
    }, recipe ? "update" : "create", "保存しました");
  }

  function toggleHidden() {
    if (!recipe) return;
    void run(async () => {
      const id = await ensureRecipeRow(recipe);
      await setHidden(id, !recipe.hidden);
      return "/";
    }, "hide", recipe.hidden ? "図鑑に戻しました" : "隠しました(図鑑のいちばん下の「隠した料理」から見られます)");
  }

  function remove() {
    if (!recipe) return;
    setConfirmDelete(false);
    void run(async () => {
      await deleteRecipe(recipe, book.logs);
      draft.clear();
      return "/";
    }, "delete", "消しました");
  }

  const back = recipe ? `/recipe?id=${encodeURIComponent(recipe.id)}` : "/";

  return (
    <>
      <BackHeader frame={AppHeader} title={recipe ? "レシピを直す" : "レシピをふやす"} href={back} />
      <main className="mx-auto flex max-w-md flex-col gap-2 px-4 pt-3">
        {draft.restored && (
          <DraftResumeNotice
            message="前回の入力途中から再開しました(スクショは貼り直してください)。"
            onDiscard={() => {
              setInput(initialInput);
              draft.clear();
            }}
          />
        )}
        <Notebook label={recipe ? "レシピを直す" : "レシピをふやす"}>
          <h2 className="nb-title">{recipe ? "レシピを直す" : "レシピをふやす"}</h2>
          {!recipe && <p className="nb-sub">料理名だけでOK。ほかは分かるところだけ</p>}
          <h3 className="nb-heading">料理名</h3>
          <input className="nb-input" aria-label="料理名" placeholder="例:筑前煮" maxLength={MAX_NAME_LENGTH} value={input.name} onChange={(e) => set("name", e.target.value)} />
          <label className="nb-line">
            <span>分類</span>
            <select className="nb-select" value={input.category} onChange={(e) => set("category", e.target.value as Category)}>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <h3 className="nb-heading">材料と作り方</h3>
          <textarea className="nb-textarea" aria-label="材料と作り方" placeholder="分かるところだけ" maxLength={MAX_BODY_LENGTH} value={input.body} onChange={(e) => set("body", e.target.value)} />
          <h3 className="nb-heading">レシピのリンク</h3>
          <input className="nb-input" type="url" inputMode="url" aria-label="レシピのリンク" placeholder="https://… を貼る" value={input.url} onChange={(e) => set("url", e.target.value)} />
          <h3 className="nb-heading">
            スクショ({count}/{MAX_SHOTS}枚・貼り付けもできます)
          </h3>
          {count < MAX_SHOTS && (
            <p>
              <label className="nb-file">
                📷 スクショを貼る
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    addFiles(Array.from(e.target.files ?? []));
                    e.target.value = "";
                  }}
                />
              </label>
            </p>
          )}
          {kept.map((s) => (
            <div key={s.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- 期限つきの URL(Supabase Storage)をそのまま出す */}
              {urls.get(s.path) && <img src={urls.get(s.path)} alt="貼ったスクショ" className="w-full rounded" width={s.width} height={s.height} />}
              <button type="button" className="nb-text-button" onClick={() => setRemoved([...removed, s])}>
                この画像を外す
              </button>
            </div>
          ))}
          {pending.map((p) => (
            <div key={p.key}>
              {/* eslint-disable-next-line @next/next/no-img-element -- 端末で選んだ画像の確認用(blob URL) */}
              <img src={p.url} alt="これから貼るスクショ" className="w-full rounded" />
              <button type="button" className="nb-text-button" onClick={() => setPending(pending.filter((x) => x.key !== p.key))}>
                この画像を外す
              </button>
            </div>
          ))}
          <h3 className="nb-heading">本の名前など</h3>
          <input className="nb-input" aria-label="本の名前など" placeholder="本の名前とページ/自己流" maxLength={MAX_SOURCE_LENGTH} value={input.source} onChange={(e) => set("source", e.target.value)} />
          {/* 保存の失敗・入力の不足は、押したボタンのすぐ上に出す(#515)。 */}
          <ActionError message={error} />
          <button type="button" className="nb-button" disabled={saving} onClick={save}>
            {saving ? "保存しています…" : recipe ? "保存する" : "ふやす"}
          </button>
          {recipe && (
            <p className="nb-line">
              <button type="button" className="nb-text-button" disabled={saving} onClick={toggleHidden}>
                {recipe.hidden ? "図鑑に戻す" : "図鑑から隠す"}
              </button>
              {!recipe.virtual && (
                <button type="button" className="nb-text-button nb-pen" disabled={saving} onClick={() => setConfirmDelete(true)}>
                  このレシピを消す
                </button>
              )}
            </p>
          )}
        </Notebook>
      </main>
      {guard.dialog}
      {recipe && (
        <ConfirmDialog
          open={confirmDelete}
          title="このレシピを消しますか?"
          message={deleteRecipeMessage(recipe, book.logs)}
          confirmLabel="レシピを消す"
          tone="danger"
          onConfirm={remove}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </>
  );
}

function isRecipeInput(v: unknown): v is RecipeInput {
  const d = v as Partial<RecipeInput> | null;
  return !!d && typeof d.name === "string" && typeof d.category === "string" && typeof d.body === "string" && typeof d.source === "string" && typeof d.url === "string";
}

function EditPageContent() {
  const params = useSearchParams();
  const id = params.get("id");
  const name = params.get("name") ?? "";
  const book = useCookbook();
  if (id) {
    const recipe = book.recipes.find((r) => r.id === id);
    return <RecipeGate book={book} recipe={recipe}>{(r) => <EditView key={r.id} book={book} recipe={r} initialName="" />}</RecipeGate>;
  }
  if (book.loading || !book.signedIn) {
    return (
      <>
        <AppHeader />
        <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
          {book.loading ? <SkeletonGroup><Skeleton className="h-96 w-full rounded-2xl" /></SkeletonGroup> : <SignInPrompt message="レシピをふやすには、ログインしてください。" />}
        </main>
      </>
    );
  }
  return <EditView book={book} recipe={null} initialName={name.slice(0, MAX_NAME_LENGTH)} />;
}

export default function EditPage() {
  return (
    <Suspense fallback={null}>
      <EditPageContent />
    </Suspense>
  );
}
