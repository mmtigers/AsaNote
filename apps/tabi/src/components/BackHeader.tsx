"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { AppHeader } from "@/components/AppHeader";

/** ヘッダーの2段目に「← もどる」と画面の名前を出す(SPEC §6.2。ほかのノートの RecordHeader と同じ形)。 */
export function BackHeader({ title, backHref = "/", action }: { title: string; backHref?: string; action?: ReactNode }) {
  const router = useRouter();
  return (
    <AppHeader>
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? router.back() : router.push(backHref))}
          className="flex-none rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-[13px] font-medium text-[var(--sub)]"
        >
          ← もどる
        </button>
        <p className="min-w-0 flex-1 truncate text-[15px] font-bold">{title}</p>
        {action}
      </div>
    </AppHeader>
  );
}
