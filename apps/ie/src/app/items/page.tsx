"use client";

import { useState } from "react";
import { LoadFailed } from "@note/core/platform/components/LoadFailed";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { AppHeader } from "@/components/AppHeader";
import { ActionError } from "@note/core/platform/components/FormError";
import { ItemSheet } from "@/components/ItemSheet";
import { NewItemSheet } from "@/components/NewItemSheet";
import { PresetPrompt } from "@/components/PresetPrompt";
import { SignInPrompt } from "@/components/SignInPrompt";
import { progressOf, sortItems } from "@/lib/progress";
import { useIe } from "@/lib/useIe";

// 毎年のこと(docs/SPEC.md §5)。全項目を月の順に並べる。足すのもここから。
export default function ItemsPage() {
  const ie = useIe();
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const opened = ie.items.find((i) => i.id === openId) ?? null;
  const list = sortItems(ie.items);

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
        <h2 className="hand text-2xl">毎年のこと</h2>
        {!ie.loadFailed && <ActionError message={ie.error} onRetry={ie.reloadNeeded ? ie.reload : undefined} />}
        {ie.loading ? (
          <SkeletonGroup>
            <Skeleton className="h-40 w-full rounded-2xl" />
          </SkeletonGroup>
        ) : !ie.signedIn ? (
          <SignInPrompt message="毎年のことを書き残すには、ログインしてください。" />
        ) : ie.loadFailed ? (
          <LoadFailed message={ie.error} onRetry={ie.reload} />
        ) : (
          <>
            {list.length === 0 ? (
              <PresetPrompt ie={ie} />
            ) : (
              <ul className="grid-paper">
                {list.map((item) => {
                  const p = progressOf(item, ie.now.year);
                  return (
                    <li key={item.id}>
                      <button type="button" onClick={() => setOpenId(item.id)} className="flex min-h-12 w-full items-baseline gap-2 py-3 text-left">
                        <span className="hand w-10 flex-none text-lg text-[var(--accent-text)]">{item.month}月</span>
                        <span className="hand min-w-0 flex-1 text-lg">{item.title}</span>
                        <span className="flex-none text-[12.5px] text-[var(--sub)]">
                          {p.done}/{p.total}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <div>
              <button type="button" onClick={() => setAdding(true)} className="rounded-full bg-[var(--accent-strong)] px-6 py-2.5 text-sm font-bold text-[var(--accent-ink)]">
                ＋ 毎年のことを足す
              </button>
            </div>
          </>
        )}
      </main>
      {adding && (
        <NewItemSheet
          ie={ie}
          onClose={() => setAdding(false)}
          onCreated={(id) => {
            setAdding(false);
            setOpenId(id);
          }}
        />
      )}
      {opened && <ItemSheet key={opened.id} item={opened} ie={ie} onClose={() => setOpenId(null)} />}
    </>
  );
}
