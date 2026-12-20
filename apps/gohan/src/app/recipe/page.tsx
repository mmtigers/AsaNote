"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { describeErrorForUser } from "@note/core/platform/errors";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { BackHeader } from "@note/core/platform/components/BackHeader";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { AppHeader } from "@/components/AppHeader";
import { ActionError } from "@note/core/platform/components/FormError";
import { NotebookWrites } from "@/components/NotebookWrites";
import { Notebook } from "@/components/Notebook";
import { RecipeArt } from "@/components/RecipeArt";
import { RecipeGate } from "@/components/RecipeGate";
import { setBestVersion, undoRecord } from "@/lib/db/recipes";
import { undoRecordMessage } from "@/lib/deleteMessages";
import { latestLog, logsOf, ratingLabel, reactionLabel, type Log, type Recipe } from "@/lib/recipes";
import { useCookbook, type Cookbook } from "@/lib/useCookbook";
import { usePhotoUrls } from "@/lib/usePhotoUrls";

const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

// レシピ(/recipe?id=。docs/SPEC.md §5・G12)。手書きノートの「書き込み」型。主ボタンは「料理する」だけ。
function RecipeView({ book, recipe, notice }: { book: Cookbook; recipe: Recipe; notice: string | null }) {
  const router = useRouter();
  const logs = logsOf(recipe.id, book.logs);
  const last = latestLog(recipe.id, book.logs);
  const urls = usePhotoUrls([...recipe.shots.map((s) => s.path), last?.photoPath ?? ""]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 取り消す前の確認(#516)。
  const [toUndo, setToUndo] = useState<Log | null>(null);
  const photo = last?.photoPath ? urls.get(last.photoPath) : recipe.shots[0] ? urls.get(recipe.shots[0].path) : undefined;

  const say: string[] = last
    ? [
        ...Object.entries(last.ratings).map(([id, r]) => `${book.nameOfAdult(id)}「${ratingLabel(r)}」`),
        ...Object.entries(last.reactions).map(([id, r]) => `${book.nameOfKid(id)}は${reactionLabel(r)}`),
      ]
    : [];

  async function run(action: () => Promise<void>, what: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await book.reload();
    } catch (e) {
      console.error(e);
      reportHandledError(`recipe/${what}`, e);
      setError(describeErrorForUser(e, "保存に失敗しました"));
    } finally {
      setBusy(false);
    }
  }

  const undo = (log: Log) => run(() => undoRecord(recipe, book.logs, log), "undo");
  const makeBest = (n: number) => run(() => setBestVersion(recipe.id, n), "best");
  const id = encodeURIComponent(recipe.id);

  return (
    <>
      {/* 戻るは画面の上の同じ形(#537)。レシピからは、いつも図鑑へ。 */}
      <BackHeader frame={AppHeader} title={recipe.name} href="/" label="← 図鑑" />
      <main className="mx-auto flex max-w-md flex-col gap-2 px-4 pt-3">
        <ActionError message={error} />
        {notice && (
          <p role="status" className="rounded-xl bg-[var(--accent-soft)] px-4 py-2.5 text-sm font-bold">
            {notice}
          </p>
        )}
        <Notebook label={`${recipe.name}のノート`}>
          <h2 className="nb-title">{recipe.name}</h2>
          <figure className="nb-photo">
            <RecipeArt recipe={recipe} shotUrl={photo} emojiSize={70} />
            {last && (
              <figcaption>
                {md(last.madeOn)}の{recipe.name}
              </figcaption>
            )}
          </figure>
          {recipe.next && <p className="nb-pen">つぎは、{recipe.next}</p>}
          <h3 className="nb-heading">材料の書き込み</h3>
          <NotebookWrites recipe={recipe} />
          {recipe.body && (
            <>
              <h3 className="nb-heading">材料と作り方</h3>
              <pre>{recipe.body}</pre>
            </>
          )}
          <h3 className="nb-heading">家族のひとこと</h3>
          {say.length === 0 ? (
            <p className="nb-sub">記録すると、ここに残ります</p>
          ) : (
            say.map((t, i) => (
              <p key={t} className="nb-say" data-side={i % 2 ? "right" : "left"}>
                {t}
              </p>
            ))
          )}
          {recipe.source && <p className="nb-sub">元:{recipe.source}</p>}
          {recipe.url && (
            <p className="truncate">
              <a href={recipe.url} target="_blank" rel="noopener noreferrer" className="nb-link nb-pen">
                🔗 {recipe.url}
              </a>
            </p>
          )}
          {recipe.shots.map((s) => {
            const url = urls.get(s.path);
            // eslint-disable-next-line @next/next/no-img-element -- 期限つきの URL(Supabase Storage)をそのまま出す
            return url ? <img key={s.id} src={url} alt="貼ったレシピの画像" className="w-full rounded" width={s.width} height={s.height} /> : null;
          })}
          <p>
            <Link href={`/edit?id=${id}`} className="nb-link">
              このレシピを直す
            </Link>
          </p>
          {recipe.versions.length > 1 && (
            <details>
              <summary>これまでの版({recipe.versions.length})</summary>
              {/* 版と定番の決まり方(SPEC §3・G14。#595)。 */}
              <p className="nb-sub">記録で「変えた点」を書くと、新しい版ができます。新しい版に「また作る」が付くと、その版が定番(うちの味)になります。「定番にする」で選び直せます。</p>
              {[...recipe.versions].reverse().map((v) => (
                <p key={v.n} className="nb-line">
                  <span className="min-w-0">
                    v{v.n}
                    {v.base ? `(v${v.base}から)` : ""} {v.change}
                  </span>
                  {v.n === recipe.best ? (
                    <span className="nb-pen flex-none">定番</span>
                  ) : (
                    <button type="button" disabled={busy || recipe.virtual} onClick={() => void makeBest(v.n)} className="nb-text-button flex-none">
                      定番にする
                    </button>
                  )}
                </p>
              ))}
            </details>
          )}
          {logs.length > 0 && (
            <details>
              <summary>記録した日({logs.length})</summary>
              {[...logs].reverse().map((l) => (
                <p key={l.id} className="nb-line">
                  <span>
                    {md(l.madeOn)} v{l.version}
                  </span>
                  <button type="button" disabled={busy} onClick={() => setToUndo(l)} className="nb-text-button" aria-label={`${md(l.madeOn)}の記録を取り消す`}>
                    取り消す
                  </button>
                </p>
              ))}
            </details>
          )}
        </Notebook>
        <button type="button" onClick={() => router.push(`/cook?id=${id}`)} className="mt-4 rounded-sm bg-[var(--ink)] py-3 text-xl text-[var(--paper)] shadow-[3px_3px_0_rgba(0,0,0,0.2)]" style={{ fontFamily: "Yomogi, sans-serif" }}>
          料理する
        </button>
        <Link href={`/record?id=${id}`} className="self-center py-2 text-sm underline" style={{ fontFamily: "Yomogi, sans-serif" }}>
          料理せずに記録する
        </Link>
      </main>
      <ConfirmDialog
        open={toUndo !== null}
        title="この記録を取り消しますか?"
        message={toUndo ? undoRecordMessage(recipe, book.logs, toUndo) : ""}
        confirmLabel="取り消す"
        tone="danger"
        onConfirm={() => {
          const log = toUndo;
          setToUndo(null);
          if (log) void undo(log);
        }}
        onCancel={() => setToUndo(null)}
      />
    </>
  );
}

/** 記録した直後の知らせ(記録の画面から ?saved= で渡る)。 */
function savedNotice(saved: string | null, n: string | null): string | null {
  if (saved === "best") return `v${n}が定番になりました`;
  if (saved === "version") return `v${n}ができました`;
  if (saved === "log") return "記録しました";
  return null;
}

function RecipePageContent() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const notice = savedNotice(params.get("saved"), params.get("n"));
  const book = useCookbook();
  const recipe = book.recipes.find((r) => r.id === id);
  return <RecipeGate book={book} recipe={recipe}>{(r) => <RecipeView book={book} recipe={r} notice={notice} />}</RecipeGate>;
}

export default function RecipePage() {
  return (
    <Suspense fallback={null}>
      <RecipePageContent />
    </Suspense>
  );
}
