"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { formatDateLabel } from "@note/core/platform/date";
import { LoadingView } from "@note/core/platform/components/LoadingView";
import { RecordForm } from "@/components/RecordForm";
import { addDaysToDate, isFutureJst, isValidDateString, todayJst } from "@/lib/jst";
import { useMembership } from "@/lib/membership";

// 1日の記録の画面(/record?date=YYYY-MM-DD)。日付が無い・正しくない・未来なら、日本時間の今日にする。
// 記録できるのは親だけ(画面の出し分けは表示のためで、サーバーも親以外の書き込みを拒否する)。
function RecordPageContent() {
  const params = useSearchParams();
  const { state } = useMembership();
  const today = todayJst();
  const requested = params.get("date") ?? "";
  const date = isValidDateString(requested) && !isFutureJst(requested) ? requested : today;

  if (state.status === "loading") return <LoadingView />;
  if (state.status !== "member" || state.member.role !== "parent") {
    return (
      <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-6 text-base leading-relaxed">
        {state.status === "signed-out" ? "ログインすると、記録をつけられます。" : "記録をつけられるのは、親(記録する人)だけです。"}{" "}
        <Link href={state.status === "signed-out" ? "/login" : "/"} className="text-[var(--accent-text)] underline underline-offset-2">
          {state.status === "signed-out" ? "ログインする" : "ホームへ"}
        </Link>
      </p>
    );
  }

  const prev = addDaysToDate(date, -1);
  const next = addDaysToDate(date, 1);

  return (
    <>
      <header className="flex flex-col gap-3">
        <Link href="/" className="inline-flex min-h-12 items-center self-start text-base text-[var(--accent-text)] underline underline-offset-2">
          ← ホームに戻る
        </Link>
        <h1 className="text-2xl font-bold">
          {formatDateLabel(date)}
          {date === today && <span className="ml-2 text-lg">(今日)</span>}
        </h1>
        {/* 前の日・次の日は、押せる高さ 48px のボタンの形(#527。おやノートは 48px 以上)。 */}
        <nav aria-label="日付の切り替え" className="flex justify-between gap-3 text-base">
          <Link href={`/record?date=${prev}`} className="inline-flex min-h-12 items-center rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 font-medium text-[var(--accent-text)]">
            ← 前の日
          </Link>
          {date < today && (
            <Link href={`/record?date=${next}`} className="inline-flex min-h-12 items-center rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 font-medium text-[var(--accent-text)]">
              次の日 →
            </Link>
          )}
        </nav>
      </header>
      <RecordForm key={date} userId={state.userId} familyId={state.member.familyId} recordDate={date} />
    </>
  );
}

export default function RecordPage() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-4 pt-6 pb-16">
      <Suspense fallback={<LoadingView />}>
        <RecordPageContent />
      </Suspense>
    </main>
  );
}
