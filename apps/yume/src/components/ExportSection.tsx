"use client";

import { useMemo, useState } from "react";
import { getGroupMembers } from "@note/core/family/db/groups";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { listAllComments, listAllLinks } from "@/lib/db/exportData";
import { LABELS, type AgePerson, type Dream, type DreamFilter } from "@/lib/dreams";
import {
  ALL_EXPORT,
  buildExportRows,
  downloadExport,
  exportFilename,
  filterForExport,
  type ExportFilter,
  type ExportFormat,
  type PeriodFilter,
  type StatusFilter,
} from "@/lib/exportDreams";

const FORMATS: readonly { value: ExportFormat; name: string; note: string }[] = [
  { value: "csv", name: "CSV", note: "Excel などの表計算ソフトで開けます" },
  { value: "md", name: "Markdown", note: "ふつうの文章として読めます" },
];

const STATUSES: readonly { value: StatusFilter; name: string }[] = [
  { value: "all", name: "すべて" },
  { value: "open", name: "まだ" },
  { value: "fulfilled", name: "叶った" },
];
const LABEL_OPTIONS: readonly { value: DreamFilter; name: string }[] = [{ value: "all", name: "すべて" }, ...LABELS];
const PERIODS: readonly { value: PeriodFilter; name: string }[] = [
  { value: "all", name: "すべて" },
  { value: "thisYear", name: "今年" },
  { value: "lastYear", name: "去年" },
  { value: "custom", name: "日付を指定" },
];

const PILL =
  "flex-none rounded-full bg-[var(--surface)] px-3.5 py-1.5 text-[13px] font-bold whitespace-nowrap text-[var(--sub)] aria-pressed:bg-[var(--accent-strong)] aria-pressed:text-[var(--accent-ink)]";
const DATE_INPUT = "rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-base";

function PillGroup<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: readonly { value: T; name: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5" role="group" aria-label={legend}>
      <span className="text-sm font-semibold text-[var(--sub)]">{legend}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={PILL}>
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );
}

interface Props {
  dreams: readonly Dream[];
  people: readonly AgePerson[];
  names: ReadonlyMap<string, string>;
  me: string;
  /** 日本時間の今日("YYYY-MM-DD")。ファイル名に使う。 */
  today: string;
  currentYear: number;
}

// 設定 › データの書き出し(SPEC §7.3)。文字だけを、この端末で作ってダウンロードする(サーバーには送らない)。
export function ExportSection({ dreams, people, names, me, today, currentYear }: Props) {
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [filter, setFilter] = useState<ExportFilter>(ALL_EXPORT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const targets = useMemo(() => filterForExport(dreams, filter, me, currentYear), [dreams, filter, me, currentYear]);
  const empty = dreams.length === 0;
  const noMatch = !empty && targets.length === 0;
  const patch = (next: Partial<ExportFilter>) => setFilter((prev) => ({ ...prev, ...next }));

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const [links, comments, memberIds] = await Promise.all([
        listAllLinks(),
        listAllComments(),
        getGroupMembers().then(
          (members) => new Set(members.map((m) => m.user_id)) as ReadonlySet<string>,
          (e: unknown) => {
            // コメントの作者が「家族」になるだけなので、書き出しは続ける。
            console.error(e);
            reportHandledError("list/yume-group-members", e);
            return null;
          },
        ),
      ]);
      downloadExport(buildExportRows({ dreams: targets, links, comments, people, names, me, memberIds, currentYear }), today, format);
    } catch (e) {
      console.error(e);
      reportHandledError("export/yume", e);
      setError(describeErrorForUser(e, "書き出しに失敗しました"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-[var(--surface-2)] p-4" aria-label="書き出し">
      <p className="text-xs leading-relaxed text-[var(--sub)]">
        見られるゆめを、条件で絞って、文字だけで書き出します(タイトル・いつごろ・誰の夢・メモ・リンク・コメント・叶った日・感想。写真は含みません)。
        追加した順に並び、この端末で作るので、サーバーには送りません。
      </p>
      <div className="flex flex-col gap-3">
        <PillGroup legend="状態" options={STATUSES} value={filter.status} onChange={(status) => patch({ status })} />
        <PillGroup legend="誰の夢か" options={LABEL_OPTIONS} value={filter.label} onChange={(label) => patch({ label })} />
        <PillGroup legend="追加した期間" options={PERIODS} value={filter.period} onChange={(period) => patch({ period })} />
        {filter.period === "custom" && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <input type="date" aria-label="はじめの日" value={filter.from} max={filter.to || undefined} onChange={(e) => patch({ from: e.target.value })} className={DATE_INPUT} />
            <span>〜</span>
            <input type="date" aria-label="おわりの日" value={filter.to} min={filter.from || undefined} onChange={(e) => patch({ to: e.target.value })} className={DATE_INPUT} />
          </div>
        )}
        {!empty && (
          <p className="text-sm font-bold" role="status">
            {targets.length}件を書き出します(全{dreams.length}件)
          </p>
        )}
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold text-[var(--sub)]">形式</legend>
        {FORMATS.map((f) => (
          <label key={f.value} className="flex items-start gap-2 text-sm">
            <input type="radio" name="export-format" value={f.value} checked={format === f.value} onChange={() => setFormat(f.value)} className="mt-1" />
            <span>
              <span className="font-bold">{f.name}</span>
              <span className="block text-xs text-[var(--sub)]">{f.note}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {error && (
        <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      {empty && <p className="text-xs text-[var(--sub)]">書き出すゆめがありません。</p>}
      {noMatch && <p className="text-xs text-[var(--sub)]">条件に合うゆめがありません。条件を変えてください。</p>}
      <button
        type="button"
        onClick={() => void run()}
        disabled={busy || empty || noMatch}
        className="self-start rounded-full bg-[var(--accent-strong)] px-5 py-2 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-60"
      >
        {busy ? "書き出しています…" : `${exportFilename(today, format)} を書き出す`}
      </button>
    </section>
  );
}
