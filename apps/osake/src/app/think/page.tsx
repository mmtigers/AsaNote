"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { AppHeader } from "@/components/AppHeader";
import { ActionError } from "@note/core/platform/components/FormError";
import { BottomSheet as Sheet } from "@note/core/platform/components/Dialog";
import { SignInPrompt } from "@/components/SignInPrompt";
import { drankNameSet, famousProgress, famousToConsider, type FamousDrink } from "@/lib/famous";
import { KINDS, KIND_ICON, KIND_LABEL, WINE_COLOR_LABEL, tasteText, type Kind } from "@/lib/kinds";
import { flag, originText } from "@/lib/origins";
import { setPrefillFamous } from "@/lib/prefill";
import { preferenceOf, tastePoints } from "@/lib/taste";
import { useOsake } from "@/lib/useOsake";

// 「飲みたい」: まだ飲んでいない有名なお酒(docs/SPEC.md §5.5)。好みに近い順。タップで詳細、「飲んだ」で記録へ。
export default function ThinkPage() {
  const router = useRouter();
  const osake = useOsake();
  const [kind, setKind] = useState<Kind | "all">("all");
  const [opened, setOpened] = useState<FamousDrink | null>(null);
  const me = osake.me ?? "";

  // 「記録した」は、自分が記録を付けたお酒の名前で判断する(家族が共有したお酒は含めない)。
  const drank = useMemo(() => {
    const mine = new Set(osake.tastings.filter((t) => t.createdBy === me).map((t) => t.drinkId));
    return drankNameSet(osake.drinks.filter((d) => mine.has(d.id)));
  }, [osake.drinks, osake.tastings, me]);

  const prefs = useMemo(() => {
    const out: Partial<Record<Kind, ReturnType<typeof preferenceOf>>> = {};
    for (const k of KINDS) out[k] = preferenceOf(tastePoints(osake.drinks, osake.tastings, k, me), k);
    return out;
  }, [osake.drinks, osake.tastings, me]);

  const entries = useMemo(() => famousToConsider(drank, kind, prefs), [drank, kind, prefs]);
  const progress = useMemo(() => famousProgress(drank, kind), [drank, kind]);

  const drankIt = (f: FamousDrink) => {
    setPrefillFamous({ kind: f.kind, name: f.name, origin: f.origin, wineColor: f.wineColor });
    router.push("/record");
  };

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4 pb-28">
        {osake.loading ? (
          <SkeletonGroup>
            <Skeleton className="h-60 w-full rounded-2xl" />
          </SkeletonGroup>
        ) : !osake.signedIn ? (
          <SignInPrompt message="まだ飲んでいない有名なお酒を見るには、ログインしてください。" />
        ) : (
          <>
            <ActionError message={osake.error} />
            <div className="flex flex-wrap gap-2" role="group" aria-label="種類のしぼり込み">
              {(["all", ...KINDS] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => setKind(k)}
                  className={`inline-flex min-h-11 items-center rounded-full border px-3 py-1.5 text-[13px] ${kind === k ? "border-[var(--accent-strong)] bg-[var(--accent-strong)] text-[var(--accent-ink)]" : "border-[var(--line)] bg-[var(--surface)]"}`}
                >
                  {k === "all" ? "すべて" : `${KIND_ICON[k]} ${KIND_LABEL[k]}`}
                </button>
              ))}
            </div>
            <p className="text-xs text-[var(--sub)]">{progress.drunk} / {progress.total}本 飲んだ</p>

            {entries.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--sub)]">
                {kind === "all" ? "有名なお酒は、ぜんぶ飲みました。" : "この種類の有名なお酒は、ぜんぶ飲みました。"}
              </p>
            ) : (
              <ul>
                {entries.map(({ drink: f, near }, i) => {
                  const heading = kind === "all" && (i === 0 || entries[i - 1]!.drink.kind !== f.kind);
                  return (
                    <li key={f.id}>
                      {heading && <h2 className="mt-3 mb-1 text-sm font-bold">{KIND_ICON[f.kind]} {KIND_LABEL[f.kind]}</h2>}
                      <button type="button" onClick={() => setOpened(f)} className="flex w-full items-center gap-3 border-b border-[var(--line)] px-1 py-3 text-left">
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-[15px] font-medium">{f.name}</span>
                            {near && <span className="flex-none rounded-full bg-[var(--accent-strong)] px-2 py-0.5 text-[12px] text-[var(--accent-ink)]">好みに近い</span>}
                          </span>
                          <span className="block truncate text-xs text-[var(--sub)]">
                            {f.origin.country ? `${flag(f.origin.country)} ` : ""}
                            {originText(f.origin)}・{tasteText(f.kind, f.axis, f.body)}
                          </span>
                        </span>
                        <span aria-hidden className="text-[var(--sub)]">›</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </main>

      {opened && (
        <Sheet title={opened.name} onClose={() => setOpened(null)}>
          <p className="text-xs text-[var(--sub)]">
            {KIND_ICON[opened.kind]} {KIND_LABEL[opened.kind]}
            {opened.wineColor ? `・${WINE_COLOR_LABEL[opened.wineColor]}` : ""}
          </p>
          <h3 className="text-lg font-bold">{opened.name}</h3>
          <p className="mt-1 text-sm text-[var(--sub)]">
            {opened.origin.country ? `${flag(opened.origin.country)} ` : ""}
            {originText(opened.origin)}
          </p>
          <p className="mt-3 text-sm">{opened.note}</p>
          <p className="mt-2 text-xs text-[var(--sub)]">{tasteText(opened.kind, opened.axis, opened.body)}</p>
          <div className="mt-5 grid gap-2" style={{ gridTemplateColumns: "1fr 1.4fr" }}>
            <button type="button" onClick={() => setOpened(null)} className="h-[52px] rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[15px] font-medium">← もどる</button>
            <button type="button" onClick={() => drankIt(opened)} className="h-[52px] rounded-[12px] bg-[var(--accent-strong)] text-[15px] font-bold text-[var(--accent-ink)]">🍷 飲んだ</button>
          </div>
        </Sheet>
      )}
    </>
  );
}
