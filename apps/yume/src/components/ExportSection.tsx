"use client";

import { useState } from "react";
import { getGroupMembers } from "@note/core/family/db/groups";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { listAllComments, listAllLinks } from "@/lib/db/exportData";
import type { AgePerson, Dream } from "@/lib/dreams";
import { buildExportRows, downloadExport, exportFilename, type ExportFormat } from "@/lib/exportDreams";

const FORMATS: readonly { value: ExportFormat; name: string; note: string }[] = [
  { value: "csv", name: "CSV", note: "Excel などの表計算ソフトで開けます" },
  { value: "md", name: "Markdown", note: "ふつうの文章として読めます" },
];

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const empty = dreams.length === 0;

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
      downloadExport(buildExportRows({ dreams, links, comments, people, names, me, memberIds, currentYear }), today, format);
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
        見られるゆめを、文字だけで書き出します(タイトル・いつごろ・誰の夢・メモ・リンク・コメント・叶った日・感想。写真は含みません)。
        追加した順に並び、この端末で作るので、サーバーには送りません。
      </p>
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
        <p role="alert" className="rounded-xl bg-[var(--holiday-soft)] px-4 py-3 text-sm text-[var(--holiday)]">
          {error}
        </p>
      )}
      {empty && <p className="text-xs text-[var(--sub)]">書き出すゆめがありません。</p>}
      <button
        type="button"
        onClick={() => void run()}
        disabled={busy || empty}
        className="self-start rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-60"
      >
        {busy ? "書き出しています…" : `${exportFilename(today, format)} を書き出す`}
      </button>
    </section>
  );
}
