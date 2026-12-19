"use client";

import { BackButton } from "@note/core/platform/components/BackHeader";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Notebook } from "@/components/Notebook";
import { NotebookWrites } from "@/components/NotebookWrites";
import { RecipeGate } from "@/components/RecipeGate";
import type { Recipe } from "@/lib/recipes";
import { useCookbook } from "@/lib/useCookbook";
import { usePhotoUrls } from "@/lib/usePhotoUrls";

type WakeState = "on" | "off" | "pending";

/** 料理中は画面を消さない(Screen Wake Lock)。使えない端末では、その旨を出す。画面に戻ったら取り直す。 */
function useWakeLock(): WakeState {
  const [state, setState] = useState<WakeState>("pending");
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    async function request() {
      try {
        if (!("wakeLock" in navigator)) throw new Error("unsupported");
        lock = await navigator.wakeLock.request("screen");
        if (!cancelled) setState("on");
      } catch {
        if (!cancelled) setState("off");
      }
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") void request();
    };
    void request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, []);
  return state;
}

// 料理中(/cook?id=。docs/SPEC.md §5)。全画面の大きい文字で、つぎへの一言・材料の書き込み・材料と作り方・元を出す。
function CookView({ recipe }: { recipe: Recipe }) {
  const router = useRouter();
  const wake = useWakeLock();
  const urls = usePhotoUrls(recipe.shots.map((s) => s.path));
  const id = encodeURIComponent(recipe.id);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--bg)] px-4 py-4">
      <div className="mx-auto max-w-md">
        {/* 戻るは画面の上にも置く(#537)。下の「とじる」も残す。 */}
        <div className="mb-3">
          <BackButton href={`/recipe?id=${id}`} replace />
        </div>
        <Notebook className="cooking" label="料理中のノート">
          <h2 className="nb-title">{recipe.name}</h2>
          {recipe.next && <p className="nb-pen">つぎは、{recipe.next}</p>}
          <NotebookWrites recipe={recipe} quiet />
          {recipe.body && <pre>{recipe.body}</pre>}
          {!recipe.body && recipe.versions.length === 1 && !recipe.url && recipe.shots.length === 0 && (
            <p className="nb-sub">材料と作り方は、まだ書いていません。「このレシピを直す」から書き足せます。</p>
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
          <p className="nb-sub" role="status">
            {wake === "on" ? "画面は消えないようにしています" : wake === "off" ? "この端末では画面が消えることがあります" : ""}
          </p>
          <button type="button" className="nb-button" onClick={() => router.replace(`/record?id=${id}`)}>
            記録する
          </button>
          <p className="text-center">
            <Link href={`/recipe?id=${id}`} replace className="nb-link">
              とじる
            </Link>
          </p>
        </Notebook>
      </div>
    </div>
  );
}

function CookPageContent() {
  const id = useSearchParams().get("id") ?? "";
  const book = useCookbook();
  const recipe = book.recipes.find((r) => r.id === id);
  return <RecipeGate book={book} recipe={recipe}>{(r) => <CookView recipe={r} />}</RecipeGate>;
}

export default function CookPage() {
  return (
    <Suspense fallback={null}>
      <CookPageContent />
    </Suspense>
  );
}
