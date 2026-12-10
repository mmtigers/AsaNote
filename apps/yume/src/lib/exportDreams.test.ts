import { describe, expect, it } from "vitest";
import type { DreamComment } from "@/lib/db/comments";
import type { Dream } from "@/lib/dreams";
import { buildCsv, buildExportRows, buildMarkdown, exportFilename, neutralizeCell, type ExportRow } from "./exportDreams";

function dream(over: Partial<Dream> & { id: string }): Dream {
  return {
    createdBy: "u1",
    title: "旅行",
    memo: "",
    label: "family",
    when: { kind: "year", year: 2030, age: null, childId: null, userId: null, trigger: null },
    color: null,
    emoji: null,
    fulfilledOn: null,
    fulfilledNote: null,
    createdAt: "2026-01-01T00:00:00Z",
    ...over,
  };
}

function comment(over: Partial<DreamComment> & { id: string; itemId: string }): DreamComment {
  return { userId: "u1", body: "いいね", createdAt: "2026-11-20T01:00:00Z", updatedAt: "2026-11-20T01:00:00Z", ...over };
}

const base = { people: [], names: new Map([["u1", "パパ"]]), me: "u1", memberIds: new Set(["u1", "u2"]) as ReadonlySet<string>, currentYear: 2026 };

describe("buildExportRows", () => {
  it("追加した順(古い順)に並べ、見られる項目をそろえる", () => {
    const rows = buildExportRows({
      ...base,
      dreams: [
        dream({ id: "b", title: "あと", createdAt: "2026-03-01T00:00:00Z", fulfilledOn: "2026-12-01", fulfilledNote: "よかった" }),
        dream({ id: "a", title: "先", createdAt: "2026-02-01T00:00:00Z", memo: "メモ", label: "self" }),
      ],
      links: [
        { itemId: "a", url: "https://example.com/1", title: "宿" },
        { itemId: "a", url: "https://example.com/2", title: null },
        { itemId: "b", url: "https://example.com/3", title: "別" },
      ],
      comments: [
        comment({ id: "c1", itemId: "a", body: "行こう" }),
        comment({ id: "c2", itemId: "a", userId: "gone", body: "楽しみ", createdAt: "2025-05-03T03:00:00Z" }),
      ],
    });
    expect(rows.map((r) => r.title)).toEqual(["先", "あと"]);
    expect(rows[0]).toEqual({
      title: "先",
      when: "2030年ごろ",
      who: "パパ",
      memo: "メモ",
      links: ["宿 https://example.com/1", "https://example.com/2"],
      comments: ["パパ 11/20: 行こう", "元メンバー 2025/5/3: 楽しみ"],
      fulfilledOn: "",
      fulfilledNote: "",
    });
    expect(rows[1]).toMatchObject({ who: "家族みんな", links: ["別 https://example.com/3"], comments: [], fulfilledOn: "2026-12-01", fulfilledNote: "よかった" });
  });

  it("ゆめが0件なら、行も0件", () => {
    expect(buildExportRows({ ...base, dreams: [], links: [], comments: [] })).toEqual([]);
  });
});

describe("neutralizeCell", () => {
  it.each(["=SUM(A1)", "+1", "-1", "@cmd", "\tx", "\rx"])("先頭が %j なら ' を付ける", (v) => {
    expect(neutralizeCell(v)).toBe(`'${v}`);
  });
  it("ふつうの文字・途中にある記号はそのまま", () => {
    expect(neutralizeCell("旅行=最高")).toBe("旅行=最高");
    expect(neutralizeCell("")).toBe("");
  });
});

const row: ExportRow = {
  title: "旅行",
  when: "いつか",
  who: "家族みんな",
  memo: "",
  links: [],
  comments: [],
  fulfilledOn: "",
  fulfilledNote: "",
};

describe("buildCsv", () => {
  it("見出しと1ゆめ1行。カンマ・引用符・改行を含むセルは囲む", () => {
    const csv = buildCsv([{ ...row, memo: 'a,"b"\nc', links: ["x https://e.com", "https://f.com"] }]);
    expect(csv.split("\r\n")[0]).toBe("タイトル,いつごろ,誰の夢,メモ,リンク,コメント,叶った日,感想");
    expect(csv).toContain('"a,""b""\nc"');
    expect(csv).toContain('"x https://e.com\nhttps://f.com"');
  });

  it("数式になる先頭の文字は無害化してから出す", () => {
    const csv = buildCsv([{ ...row, title: '=HYPERLINK("http://evil")', memo: "@x", fulfilledNote: "-1" }]);
    const line = csv.split("\r\n")[1] ?? "";
    expect(line.startsWith(`"'=HYPERLINK(""http://evil"")"`)).toBe(true);
    expect(line).toContain(",'@x,");
    expect(line.endsWith(",'-1")).toBe(true);
  });

  it("ゆめが0件でも見出しだけは出る", () => {
    expect(buildCsv([])).toBe("タイトル,いつごろ,誰の夢,メモ,リンク,コメント,叶った日,感想");
  });
});

describe("buildMarkdown", () => {
  it("ゆめごとに見出しを付け、あるものだけ出す", () => {
    const md = buildMarkdown(
      [
        row,
        { ...row, title: "海へ\n行く", memo: "一行目\n二行目", links: ["宿 https://e.com"], comments: ["パパ 11/20: a\nb"], fulfilledOn: "2026-12-01", fulfilledNote: "最高" },
      ],
      "2026-12-10",
    );
    expect(md).toBe(
      [
        "# ゆめノート 書き出し",
        "",
        "2026-12-10 · 2件",
        "",
        "## 旅行",
        "",
        "- いつごろ: いつか",
        "- 誰の夢: 家族みんな",
        "",
        "## 海へ 行く",
        "",
        "- いつごろ: いつか",
        "- 誰の夢: 家族みんな",
        "- 叶った日: 2026-12-01",
        "- 感想: 最高",
        "- メモ: 一行目",
        "  二行目",
        "- リンク:",
        "  - 宿 https://e.com",
        "- コメント:",
        "  - パパ 11/20: a",
        "    b",
        "",
      ].join("\n"),
    );
  });
});

describe("exportFilename", () => {
  it("yume-note-日付.拡張子", () => {
    expect(exportFilename("2026-12-10", "csv")).toBe("yume-note-2026-12-10.csv");
    expect(exportFilename("2026-12-10", "md")).toBe("yume-note-2026-12-10.md");
  });
});
