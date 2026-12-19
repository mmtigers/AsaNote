"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { formatDateLabel } from "@note/core/platform/date";
import { LoadingView } from "@note/core/platform/components/LoadingView";
import { MembershipLoadError } from "@/components/MembershipLoadError";
import { RecordForm } from "@/components/RecordForm";
import { addDaysToDate, isFutureJst, isValidDateString, todayJst } from "@/lib/jst";
import { useMembership } from "@/lib/membership";

// 1日の記録の画面(/record?date=YYYY-MM-DD)。日付が無い・正しくない・未来なら、日本時間の今日にする。
// 記録できるのは親だけ(画面の出し分けは表示のためで、サーバーも親以外の書き込みを拒否する)。
// 家族の情報を読み込めなかったとき(電波の弱い場所など)は、前回この端末で「親」と読み込めていれば、その控えで
// 記録のフォームを出す(入力は端末に下書きとして残る。#571)。控えが無ければ、もう一度読み込むよう案内する。
const OFFLINE_NOTICE =
  "家族の情報を読み込めませんでした。通信できないため、いまは完了できません。途中までの入力はこの端末に残ります。電波の良いところで「もう一度読み込む」を押してください。";

function RecordPageContent() {
  const params = useSearchParams();
  const { state, refresh } = useMembership();
  const today = todayJst();
  const requested = params.get("date") ?? "";
  const date = isValidDateString(requested) && !isFutureJst(requested) ? requested : today;

  if (state.status === "loading") return <LoadingView />;
  const offline = state.status === "error" && state.lastKnown?.role === "parent" ? state.lastKnown : null;
  if (state.status === "error" && !offline) return <MembershipLoadError error={state.error} onRetry={refresh} />;
  const recorder = offline ?? (state.status === "member" && state.member.role === "parent" ? { userId: state.userId, familyId: state.member.familyId } : null);
  if (!recorder) {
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
      {offline && state.status === "error" && <MembershipLoadError error={state.error} onRetry={refresh} notice={OFFLINE_NOTICE} />}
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
      <RecordForm key={date} userId={recorder.userId} familyId={recorder.familyId} recordDate={date} />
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
