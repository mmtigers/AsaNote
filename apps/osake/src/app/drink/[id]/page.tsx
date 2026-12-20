"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { useToast } from "@note/core/platform/components/Toast";
import { AppHeader } from "@/components/AppHeader";
import { ActionError } from "@note/core/platform/components/FormError";
import { SignInPrompt } from "@/components/SignInPrompt";
import { CUPS_LABEL, KIND_ICON, KIND_LABEL, RATING_LABEL, SCENE_LABEL, WINE_COLOR_LABEL, tasteText } from "@/lib/kinds";
import { signedPhotoUrls } from "@/lib/db/drinks";
import { flag, originText } from "@/lib/origins";
import { setPrefillDrink } from "@/lib/prefill";
import { removeDrinkMessage, removeTastingMessage } from "@/lib/deleteMessages";
import { useOsake } from "@/lib/useOsake";

// お酒を開いた画面(docs/SPEC.md §5)。記録の一覧・もう一度飲んだ・家族への共有・直す(#599)・消す。下のバーに 左「← もどる」・右「🍷 もう一度飲んだ」。
export default function DrinkPage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const osake = useOsake();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  // 消す前の確認(#516)。どの記録を消すかを持つ。
  const [tastingToRemove, setTastingToRemove] = useState<string | null>(null);

  const back = () => (window.history.length > 1 ? router.back() : router.push("/log"));
  const drink = osake.drinks.find((d) => d.id === id) ?? null;
  const mine = !!drink && drink.createdBy === osake.me;
  const tastings = osake.tastings
    .filter((t) => t.drinkId === id)
    .sort((a, b) => b.tastedOn.localeCompare(a.tastedOn) || b.createdAt.localeCompare(a.createdAt));
  const photoKey = useMemo(() => tastings.map((t) => t.photoPath).filter((p): p is string => !!p).sort().join("\n"), [tastings]);
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (!photoKey) return;
    let cancelled = false;
    signedPhotoUrls(photoKey.split("\n")).then(
      (map) => {
        if (!cancelled) setUrls(map);
      },
      (e: unknown) => {
        console.error(e);
        reportHandledError("osake/photo-urls", e);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [photoKey]);
  const nameOf = (userId: string) => osake.people.find((p) => p.id === userId)?.name ?? "家族";

  const again = () => {
    if (!drink) return;
    setPrefillDrink(drink.id);
    router.push("/record");
  };

  const removeDrink = async () => {
    if (!drink) return;
    setConfirming(false);
    if (await osake.removeDrink(drink.id)) {
      toast("消しました");
      router.replace("/log");
    }
  };

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4 pb-28">
        {osake.loading ? (
          <SkeletonGroup>
            <Skeleton className="h-40 w-full rounded-2xl" />
          </SkeletonGroup>
        ) : !osake.signedIn ? (
          <SignInPrompt message="見るには、ログインしてください。" />
        ) : !drink ? (
          <p className="py-10 text-center text-sm text-[var(--sub)]">このお酒は見つかりませんでした。</p>
        ) : (
          <>
            <ActionError message={osake.error} />
            <header>
              <p className="text-xs text-[var(--sub)]">
                {KIND_ICON[drink.kind]} {KIND_LABEL[drink.kind]}
                {drink.wineColor ? `・${WINE_COLOR_LABEL[drink.wineColor]}` : ""}
              </p>
              <h1 className="text-xl font-bold">{drink.name}</h1>
              {originText(drink.origin) && (
                <p className="text-sm text-[var(--sub)]">
                  {drink.origin.country ? `${flag(drink.origin.country)} ` : ""}
                  {originText(drink.origin)}
                </p>
              )}
              {!mine && <p className="mt-1 text-xs text-[var(--sub)]">{nameOf(drink.createdBy)}さんのお酒です</p>}
            </header>

            <section aria-label="記録">
              <h2 className="mb-1 text-sm font-bold">記録({tastings.length}件)</h2>
              <ul>
                {tastings.map((t) => (
                  <li key={t.id} className="border-b border-[var(--line)] py-3 last:border-b-0">
                    <p className="flex items-baseline justify-between text-sm">
                      <span className="font-medium">
                        {t.tastedOn.replaceAll("-", "/")}
                        {t.createdBy !== osake.me && <span className="ml-2 text-xs font-normal text-[var(--sub)]">{nameOf(t.createdBy)}</span>}
                      </span>
                      <span className="text-[var(--sub)]">{RATING_LABEL[t.rating]}</span>
                    </p>
                    <p className="text-xs text-[var(--sub)]">
                      {tasteText(drink.kind, t.axis, t.body)} · {CUPS_LABEL[t.cups]} · {SCENE_LABEL[t.scene]}
                    </p>
                    {t.photoPath && urls.get(t.photoPath) && (
                      // eslint-disable-next-line @next/next/no-img-element -- 期限つきの署名付き URL(next/image の最適化の対象外)
                      <img src={urls.get(t.photoPath)} alt="ラベルの写真" className="mt-2 max-h-56 rounded-lg" />
                    )}
                    {t.memo && <p className="mt-1 text-sm whitespace-pre-wrap">{t.memo}</p>}
                    {t.createdBy === osake.me && (
                      <div className="mt-1 flex items-center gap-4">
                        {/* 直す(#599)。自分の記録だけ。記録の画面を、この記録の内容が入った状態で開く。 */}
                        <button
                          type="button"
                          onClick={() => router.push(`/record/edit?id=${encodeURIComponent(t.id)}`)}
                          className="inline-flex min-h-11 items-center rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-4 text-[13px] font-medium"
                        >
                          ✏️ 直す
                        </button>
                        <button type="button" onClick={() => setTastingToRemove(t.id)} className="inline-flex min-h-11 items-center text-xs text-[var(--sub)] underline">この記録を消す</button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            {mine && osake.inGroup && (
              <label className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm">
                <span>家族にも見せる</span>
                <input type="checkbox" checked={drink.shared} onChange={async (e) => {
                    const shared = e.target.checked;
                    if (await osake.toggleShared(drink.id, shared)) toast(shared ? "家族に見せるようにしました" : "家族に見せるのをやめました");
                  }} className="h-5 w-5" />
              </label>
            )}

            {mine && (
              <div>
                <button type="button" onClick={() => setConfirming(true)} className="inline-flex min-h-11 items-center text-sm text-[var(--sub)] underline">このお酒を消す</button>
              </div>
            )}
          </>
        )}
      </main>
      {drink && (
        <ConfirmDialog
          open={confirming}
          title={`「${drink.name}」を消しますか?`}
          message={removeDrinkMessage(drink.name, tastings, osake.me)}
          confirmLabel="お酒を消す"
          tone="danger"
          onConfirm={() => void removeDrink()}
          onCancel={() => setConfirming(false)}
        />
      )}
      <ConfirmDialog
        open={tastingToRemove !== null}
        title="この記録を消しますか?"
        message={removeTastingMessage(tastings.find((t) => t.id === tastingToRemove) ?? null)}
        confirmLabel="記録を消す"
        tone="danger"
        onConfirm={async () => {
          const target = tastingToRemove;
          setTastingToRemove(null);
          if (target && (await osake.removeTasting(target))) toast("記録を消しました");
        }}
        onCancel={() => setTastingToRemove(null)}
      />
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--bg)] px-4 pt-2 pb-[max(env(safe-area-inset-bottom),8px)]">
        <div className="mx-auto grid max-w-md gap-2" style={{ gridTemplateColumns: "1fr 1.4fr" }}>
          <button type="button" onClick={back} className="h-[52px] rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[15px] font-medium">← もどる</button>
          <button type="button" onClick={again} disabled={!drink} className="h-[52px] rounded-[12px] bg-[var(--accent-strong)] text-[15px] font-bold text-[var(--accent-ink)] disabled:opacity-50">🍷 もう一度飲んだ</button>
        </div>
      </div>
    </>
  );
}
