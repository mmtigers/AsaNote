"use client";

import { ChildName } from "@note/core/family/components/ChildName";
import { useChildAvatarUrls } from "@note/core/family/db/childAvatars";
import { BackButton } from "@note/core/platform/components/BackHeader";
import { ClientOnly } from "@note/core/platform/components/ClientOnly";
import { SkeletonList } from "@note/core/platform/components/Skeleton";
import { useMemo, useState, type ChangeEvent } from "react";
import { UNASSIGNED_FILTER } from "@note/core/childRecord/childFilter";
import { ChildSwitcher } from "@note/core/childRecord/components/ChildSwitcher";
import { useAuth } from "@/lib/auth/AuthProvider";
import { addDays, formatDateLabel } from "@note/core/platform/date";
import { useToday } from "@note/core/platform/useToday";
import { useDateFollowingToday } from "@note/core/platform/useDayRollover";
import { useGroupMembers } from "@note/core/family/db/groups";
import { isOwnRecord } from "@note/core/childRecord/ownership";
import { useChildren } from "@/lib/db/children";
import { useRecordsTimeline } from "@/lib/db/queries";
import { buildDiaryText } from "@/lib/recordPreview";
import { buildCsvContent, buildCsvFilename, buildExportFilename, downloadCsv, selectExportEntries } from "./selectEntries";

function ExportHeader() {
  return (
    <header className="print:hidden">
      {/* 設定 › データと、これまでの記録の両方から開くので、来た画面へ戻る(履歴が無ければ設定へ。#538・#527)。 */}
      <BackButton fallbackHref="/settings" />
      <h1 className="mt-2 text-lg font-bold">記録をエクスポート</h1>
      <p className="mt-1 text-xs text-[var(--sub)]">
        期間を指定して日記形式で出力し、印刷またはPDF保存できます。学校の先生やスクールカウンセラーへの共有を想定しています。
      </p>
    </header>
  );
}

// 学校・カウンセラー等への共有を想定したエクスポート画面。サーバーへは何も送信せず、
// ブラウザの印刷機能(「PDFとして保存」)で完結させる(#2)。メールアドレス等の個人情報は
// 出力に含めず、パートナーの記録は「(パートナーの記録)」という表示のみに留める。
//
// 期間の初期値は「今日」で決まる。静的な HTML に描くと、ビルドした日の日付が残って React のエラー(#418)になるので、
// 端末で動き始めてから描く。
export default function ExportPage() {
  return (
    <ClientOnly
      fallback={
        <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-6 pb-10 print:max-w-none print:gap-3 print:p-0">
          <ExportHeader />
          <SkeletonList />
        </main>
      }
    >
      <ExportContent />
    </ClientOnly>
  );
}

function ExportContent() {
  const { session, loading: authLoading } = useAuth();
  const records = useRecordsTimeline();
  const members = useGroupMembers();
  const children = useChildren();
  const hasPartner = (members?.length ?? 0) > 1;
  // 子どもが2人以上のときだけ、子どもの絞り込みと子ども名の出力を有効にする(#127)。
  const childList = useMemo(() => children ?? [], [children]);
  const multiChild = childList.length >= 2;
  const avatarUrls = useChildAvatarUrls(childList);
  const childAvatarUrls = useMemo(() => new Map(childList.map((c) => [c.id, c.avatar_path ?? null])), [childList]);
  const childAvatarUrl = (id: string | null | undefined) => {
    const path = id ? childAvatarUrls.get(id) : null;
    return path ? avatarUrls.get(path) : null;
  };
  const childNames = useMemo(() => new Map(childList.map((c) => [c.id, c.name])), [childList]);

  // 開いたまま日付が変わったら「今日」を更新し、期間の終わりも(手で変えていなければ)今日へ合わせる(#551)。
  const today = useToday();
  const [startDate, setStartDate] = useState(() => addDays(today, -30));
  const [endDate, setEndDate] = useDateFollowingToday(today);
  const [includePartner, setIncludePartner] = useState(true);
  const [selectedChild, setSelectedChild] = useState<string | null>(null);
  // 子どもが1人以下になったら、選択が残っていても「すべて」として扱う。
  const childFilter = multiChild ? selectedChild : null;
  // 未分類の記録があるときだけ「未分類」を選べるようにする。
  const hasUnassigned = records?.some((r) => !r.childId) ?? false;

  const entries = useMemo(() => {
    if (!records) return [];
    return selectExportEntries(records, {
      startDate,
      endDate,
      includePartner,
      childFilter,
      currentUserId: session?.user.id,
      authLoading,
    });
  }, [records, startDate, endDate, includePartner, childFilter, session?.user.id, authLoading]);

  // 印刷ダイアログの「PDFとして保存」はdocument.titleをファイル名の候補にするため、
  // このページを開いている間だけ期間入りのファイル名に差し替える(#2-2)。
  // 印刷ダイアログの「PDFとして保存」はdocument.titleをファイル名の候補にする。
  // useEffectでdocument.titleを持続的に差し替える案は、Next.jsのMetadata API
  // (layout.tsxのtitle)が別の再レンダリングのたびに"あさノート"へ書き戻してしまい
  // 効果が消えてしまったため(#2-2)、window.print()を呼ぶ直前の同期処理で
  // 差し替える方式にしている(このイベントハンドラ内では再レンダリングが割り込まない)。
  // afterprintで印刷後に元のタブタイトルへ戻す。
  function handlePrint() {
    const original = document.title;
    document.title = buildExportFilename(startDate, endDate);
    const restoreTitle = () => {
      document.title = original;
      window.removeEventListener("afterprint", restoreTitle);
    };
    window.addEventListener("afterprint", restoreTitle);
    window.print();
  }

  // CSVは印刷/PDF保存とは別に、Excel等で並び替え・集計しやすい列形式で出力する(#4-2)。
  function handleDownloadCsv() {
    const content = buildCsvContent(entries, session?.user.id, authLoading, multiChild ? childNames : undefined);
    downloadCsv(buildCsvFilename(startDate, endDate), content);
  }

  // 印刷の見出しには、子どもを選んだときだけその名前を出す(よるノートと同じ。ファイル名には含めない)。
  // 「すべて」のときは、記録ごとに子ども名を出して見分けられるようにする。
  const printTitleChild = childFilter === UNASSIGNED_FILTER ? "未分類" : childFilter ? childNames.get(childFilter) : null;

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-6 pb-10 print:max-w-none print:gap-3 print:p-0">
      <ExportHeader />

      <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] p-4 print:hidden">
        {multiChild && (
          <ChildSwitcher
            childList={childList}
            selectedId={childFilter}
            onSelect={setSelectedChild}
            allowAll
            allowUnassigned={hasUnassigned}
          />
        )}
        <div className="flex items-center gap-2.5">
          <label className="w-16 flex-none text-xs text-[var(--sub)]" htmlFor="export-start">
            開始日
          </label>
          <input
            id="export-start"
            type="date"
            value={startDate}
            max={endDate}
            onChange={(e: ChangeEvent<HTMLInputElement>) => e.target.value && setStartDate(e.target.value)}
            className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-base font-medium tabular-nums"
          />
        </div>
        <div className="flex items-center gap-2.5">
          <label className="w-16 flex-none text-xs text-[var(--sub)]" htmlFor="export-end">
            終了日
          </label>
          <input
            id="export-end"
            type="date"
            value={endDate}
            min={startDate}
            max={today}
            onChange={(e: ChangeEvent<HTMLInputElement>) => e.target.value && setEndDate(e.target.value)}
            className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-base font-medium tabular-nums"
          />
        </div>
        {hasPartner && (
          <label className="flex items-center gap-2 text-[13px] text-[var(--ink)]">
            <input
              type="checkbox"
              checked={includePartner}
              onChange={(e) => setIncludePartner(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            パートナーの記録も含める
          </label>
        )}
        {/* 出力する件数を、印刷・CSV の前に確かめられるようにする(よるノートと同じ位置・文言。#556)。 */}
        <p className="text-[12px] text-[var(--sub)]" aria-live="polite">
          {records === undefined ? "対象: 読み込み中…" : `対象: ${entries.length}件`}
        </p>
        <button
          type="button"
          onClick={handlePrint}
          disabled={entries.length === 0}
          className="rounded-full bg-[var(--accent-strong)] py-3 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-60"
        >
          🖨️ 印刷する(PDFとして保存も可能)
        </button>
        <button
          type="button"
          onClick={handleDownloadCsv}
          disabled={entries.length === 0}
          className="rounded-full border border-[var(--accent)] py-3 text-sm font-bold text-[var(--accent-text)] disabled:opacity-60"
        >
          📊 CSVでダウンロード
        </button>
      </section>

      <h2 className="hidden text-base font-bold print:block">
        登校の記録{printTitleChild ? `(${printTitleChild})` : ""}({formatDateLabel(startDate)}〜{formatDateLabel(endDate)})
      </h2>

      {/* 記録の読み込みが終わるまでは「記録がありません」と出さない(#556)。 */}
      {records === undefined ? (
        <div className="print:hidden">
          <SkeletonList />
        </div>
      ) : entries.length === 0 ? (
        <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-6 text-center text-sm text-[var(--sub)] print:hidden">
          この期間の記録がありません。
        </p>
      ) : (
        <ul className="flex flex-col gap-3 print:gap-2">
          {entries.map((record) => {
            const own = isOwnRecord(record, session?.user.id, authLoading);
            const childName = multiChild && !printTitleChild && record.childId ? childNames.get(record.childId) : null;
            return (
              <li
                key={record.id}
                className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 print:break-inside-avoid print:rounded-none print:border-0 print:border-b print:border-[#ddd] print:px-0 print:py-2"
              >
                <p className="text-sm font-bold">
                  {formatDateLabel(record.recordDate)}
                  {childName && <ChildName className="ml-2" name={childName} url={childAvatarUrl(record.childId)} size={16} />}
                  {!own && <span className="ml-2 text-xs font-normal text-[var(--sub)]">(パートナーの記録)</span>}
                </p>
                <p className="mt-1 text-sm leading-relaxed">{buildDiaryText(record)}</p>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
