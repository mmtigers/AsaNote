import { describe, expect, it } from "vitest";
import type { Work } from "@/lib/db/works";
import { workHref } from "@/components/gallery/WorkGrid";
import { parseContext, parseListView, siblingsOf } from "./workSiblings";

const w = (id: string, childId: string, madeOn: string, extra: Partial<Work> = {}) =>
  ({ id, childId, madeOn, createdAt: `${madeOn}T00:00:00Z`, isFeatured: false, ...extra }) as Work;

const works = [
  w("a", "c1", "2026-11-20", { isFeatured: true }),
  w("b", "c1", "2026-05-08"),
  w("c", "c1", "2025-09-20", { isFeatured: true }),
  w("d", "c2", "2026-10-01", { isFeatured: true }),
];

describe("siblingsOf", () => {
  it("部屋から開いたら、同じ子どもの同じ年度", () => {
    expect(siblingsOf(works[1]!, works, "room").map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("常設展から開いたら、同じ子どもの常設展の作品(年度を問わない)", () => {
    expect(siblingsOf(works[0]!, works, "featured").map((x) => x.id)).toEqual(["a", "c"]);
  });

});

describe("parseContext", () => {
  it("知らない値は部屋として扱う", () => {
    expect(parseContext("featured")).toBe("featured");
    expect(parseContext(null)).toBe("room");
    expect(parseContext("x")).toBe("room");
  });
});

describe("siblingsOf の並び順と額縁の絞り込み(#580)", () => {
  const list = [
    w("n1", "c1", "2026-11-20", { frame: "gold" }),
    w("n2", "c1", "2026-08-01", { frame: "silver" }),
    w("n3", "c1", "2026-06-10", { frame: "gold" }),
    w("n4", "c1", "2026-04-05", { frame: "gold" }),
  ];

  it("古い順を渡すと、一覧と同じく古い順にたどる", () => {
    expect(siblingsOf(list[3]!, list, "room", { order: "oldest", frame: null }).map((x) => x.id)).toEqual(["n4", "n3", "n2", "n1"]);
  });

  it("額縁で絞ると、その額縁の作品だけ(件数も一覧と同じ)", () => {
    expect(siblingsOf(list[0]!, list, "room", { order: "newest", frame: "gold" }).map((x) => x.id)).toEqual(["n1", "n3", "n4"]);
    expect(siblingsOf(list[0]!, list, "room", { order: "oldest", frame: "gold" }).map((x) => x.id)).toEqual(["n4", "n3", "n1"]);
  });

  it("開いている作品が絞り込みから外れても(詳細で額縁を変えたとき)、その位置に残す", () => {
    expect(siblingsOf(list[1]!, list, "room", { order: "newest", frame: "gold" }).map((x) => x.id)).toEqual(["n1", "n2", "n3", "n4"]);
  });

  it("指定が無ければ、今までどおり新しい順・すべての額縁", () => {
    expect(siblingsOf(list[0]!, list, "room").map((x) => x.id)).toEqual(["n1", "n2", "n3", "n4"]);
  });
});

describe("parseListView(#580)", () => {
  it("知らない値・無い値は既定(新しい順・すべて)", () => {
    expect(parseListView(null, null)).toEqual({ order: "newest", frame: null });
    expect(parseListView("x", "plastic")).toEqual({ order: "newest", frame: null });
    expect(parseListView("oldest", "gold")).toEqual({ order: "oldest", frame: "gold" });
  });
});

describe("workHref(#580)", () => {
  it("既定のときは並び順・絞り込みを付けない(今までと同じ URL)", () => {
    expect(workHref("a", "room")).toBe("/work?id=a&from=room");
    expect(workHref("a", "featured", { order: "newest", frame: null })).toBe("/work?id=a&from=featured");
  });

  it("古い順・額縁の絞り込みを URL に載せる", () => {
    expect(workHref("a", "room", { order: "oldest", frame: "gold" })).toBe("/work?id=a&from=room&order=oldest&frame=gold");
  });
});
