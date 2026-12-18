import { commentAuthor, formatCommentDate, type DreamComment } from "@/lib/db/comments";
import type { ExportLink } from "@/lib/db/exportData";
import { toDateInputValue } from "@note/core/platform/date";
import { filterDreams, labelText, whenText, type AgePerson, type Dream, type DreamFilter } from "@/lib/dreams";

// ゆめの書き出し(docs/SPEC.md §7.3・§11 Y53〜Y55)。文字だけ。写真は含めない。
// 端末で作る(サーバーには送らない)。ここは、画面にも通信にも触れない純粋な関数だけ。

export interface ExportRow {
  title: string;
  when: string;
  who: string;
  memo: string;
  /** 「タイトル URL」または「URL」。足した順。 */
  links: string[];
  /** 「名前 日付: 本文」。古い順。 */
  comments: string[];
  fulfilledOn: string;
  fulfilledNote: string;
}

export interface ExportSource {
  dreams: readonly Dream[];
  links: readonly ExportLink[];
  comments: readonly DreamComment[];
  people: readonly AgePerson[];
  names: ReadonlyMap<string, string>;
  me: string;
  memberIds: ReadonlySet<string> | null;
  currentYear: number;
}

// ---------------------------------------------------------------------
// 書き出す対象の絞り込み(状態・誰の夢か・追加した期間)
// ---------------------------------------------------------------------

export type StatusFilter = "all" | "open" | "fulfilled";
export type PeriodFilter = "all" | "thisYear" | "lastYear" | "custom";

export interface ExportFilter {
  /** まだ叶っていない / 叶った。 */
  status: StatusFilter;
  /** 誰の夢か(一覧の絞り込みと同じ)。 */
  label: DreamFilter;
  /** 追加した日の期間。custom のときは from〜to("YYYY-MM-DD"。空なら、その側は区切らない)。 */
  period: PeriodFilter;
  from: string;
  to: string;
}

export const ALL_EXPORT: ExportFilter = { status: "all", label: "all", period: "all", from: "", to: "" };

/** 書き出すゆめを絞り込む。条件は、すべて満たすものだけ残す(AND)。 */
export function filterForExport(dreams: readonly Dream[], filter: ExportFilter, me: string, currentYear: number): Dream[] {
  return filterDreams(dreams, filter.label, me).filter((d) => {
    if (filter.status === "open" && d.fulfilledOn !== null) return false;
    if (filter.status === "fulfilled" && d.fulfilledOn === null) return false;
    if (filter.period === "all") return true;
    const day = toDateInputValue(new Date(d.createdAt));
    if (filter.period === "thisYear") return day.startsWith(`${currentYear}-`);
    if (filter.period === "lastYear") return day.startsWith(`${currentYear - 1}-`);
    return (filter.from === "" || day >= filter.from) && (filter.to === "" || day <= filter.to);
  });
}

/** 追加した順(古い順)に、書き出す行を作る(Y54)。 */
export function buildExportRows(src: ExportSource): ExportRow[] {
  const sorted = [...src.dreams].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return sorted.map((d) => ({
    title: d.title,
    when: whenText(d.when, src.people),
    who: labelText(d, src.names),
    memo: d.memo,
    links: src.links.filter((l) => l.itemId === d.id).map((l) => (l.title ? `${l.title} ${l.url}` : l.url)),
    comments: src.comments
      .filter((c) => c.itemId === d.id)
      .map((c) => `${commentAuthor(c.userId, src.me, src.names, src.memberIds)} ${formatCommentDate(c.createdAt, src.currentYear)}: ${c.body}`),
    fulfilledOn: d.fulfilledOn ?? "",
    fulfilledNote: d.fulfilledNote ?? "",
  }));
}

// ---------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------

export const CSV_HEADER = ["タイトル", "いつごろ", "誰の夢", "メモ", "リンク", "コメント", "叶った日", "感想"] as const;

/** 表計算ソフトで数式として実行されないよう、セルの先頭の = + - @(と、タブ・改行)の前に ' を付ける(§7.3)。 */
export function neutralizeCell(value: string): string {
  return /^[=+\-@\t\r\n]/.test(value) ? `'${value}` : value;
}

/** RFC 4180 のとおり、カンマ・ダブルクォート・改行を含むセルは囲み、中のダブルクォートは二重にする。 */
function escapeCsvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function cell(value: string): string {
  return escapeCsvField(neutralizeCell(value));
}

/** 1ゆめ1行。リンクとコメントは、1つのセルに改行でまとめる(Y53)。BOM は、ダウンロードのときに付ける。 */
export function buildCsv(rows: readonly ExportRow[]): string {
  const lines = [CSV_HEADER.map(cell).join(",")];
  for (const r of rows) {
    lines.push(
      [r.title, r.when, r.who, r.memo, r.links.join("\n"), r.comments.join("\n"), r.fulfilledOn, r.fulfilledNote].map(cell).join(","),
    );
  }
  return lines.join("\r\n");
}

// ---------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------

function oneLine(value: string): string {
  return value.replace(/\s*[\r\n]+\s*/g, " ").trim();
}

/** 複数行の文字を、箇条書きの中に収める(2行目からは字下げする)。 */
function indented(value: string, indent: string): string {
  return value.replace(/\r\n?/g, "\n").split("\n").join(`\n${indent}`);
}

/** ゆめごとに見出しを付けた Markdown。today は "YYYY-MM-DD"。 */
export function buildMarkdown(rows: readonly ExportRow[], today: string): string {
  const out: string[] = ["# ゆめノート 書き出し", "", `${today} · ${rows.length}件`];
  for (const r of rows) {
    out.push("", `## ${oneLine(r.title)}`, "");
    out.push(`- いつごろ: ${oneLine(r.when)}`, `- 誰の夢: ${oneLine(r.who)}`);
    if (r.fulfilledOn) out.push(`- 叶った日: ${r.fulfilledOn}`);
    if (r.fulfilledNote) out.push(`- 感想: ${indented(r.fulfilledNote, "  ")}`);
    if (r.memo) out.push(`- メモ: ${indented(r.memo, "  ")}`);
    if (r.links.length > 0) {
      out.push("- リンク:");
      for (const l of r.links) out.push(`  - ${oneLine(l)}`);
    }
    if (r.comments.length > 0) {
      out.push("- コメント:");
      for (const c of r.comments) out.push(`  - ${indented(c, "    ")}`);
    }
  }
  return `${out.join("\n")}\n`;
}

// ---------------------------------------------------------------------
// ファイル
// ---------------------------------------------------------------------

export type ExportFormat = "csv" | "md";

/** yume-note-2026-12-10.csv(today は日本時間の "YYYY-MM-DD"。Y55)。 */
export function exportFilename(today: string, format: ExportFormat): string {
  return `yume-note-${today}.${format}`;
}

/** 端末にダウンロードさせる。CSV は、Excel でも文字化けしないよう UTF-8 の BOM を付ける(Y55)。 */
export function downloadExport(rows: readonly ExportRow[], today: string, format: ExportFormat): void {
  const text = format === "csv" ? `﻿${buildCsv(rows)}` : buildMarkdown(rows, today);
  const blob = new Blob([text], { type: format === "csv" ? "text/csv;charset=utf-8" : "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = exportFilename(today, format);
  link.click();
  URL.revokeObjectURL(url);
}
