import { describe, expect, it } from "vitest";
import { createFakeSupabase } from "../testing/fakeSupabase";
import { LIST_PAGE_SIZE, fetchAllRows, type PagedQuery } from "./fetchAllRows";

type Row = { id: string; day: string };

// max_rows(1回に返す上限)が 1000 のモックの PostgREST に、2500 行を入れる。同じ日の行が多い(並び順が一意でない)。
function table(count = 2500) {
  const fake = createFakeSupabase({ maxRows: 1000, unstableTies: true });
  const rows = fake.rows("items");
  for (let i = 0; i < count; i++) rows.push({ id: `r${String(count - i).padStart(5, "0")}`, day: `2026-01-0${(i % 3) + 1}` });
  const query = () => fake.client.from("items").select("id, day") as unknown as PagedQuery<Row>;
  return { fake, query };
}

describe("fetchAllRows(#490)", () => {
  it("上限(1000 行)を超えても、すべての行を1回ずつ返す", async () => {
    const { query } = table();
    const rows = await fetchAllRows(query, { order: [{ column: "day" }] });
    expect(rows).toHaveLength(2500);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2500);
  });

  it("並び順の最後に一意な列(既定 id)を足し、指定の並び順を保つ", async () => {
    const { fake, query } = table();
    const rows = await fetchAllRows(query, { order: [{ column: "day", ascending: false }] });
    expect(rows[0]!.day).toBe("2026-01-03");
    expect(rows.at(-1)!.day).toBe("2026-01-01");
    const days = rows.map((r) => r.day);
    expect(days).toEqual([...days].sort().reverse());
    expect(fake.calls.filter((c) => c.op === "select")).toHaveLength(3);
  });

  it("ちょうど1ページ分なら、次の(空の)ページまで読んで終える", async () => {
    const { query } = table(LIST_PAGE_SIZE);
    expect(await fetchAllRows(query)).toHaveLength(LIST_PAGE_SIZE);
  });

  it("複数の列が主キーの表は、その列をすべて並び順に足す", async () => {
    const orders: string[] = [];
    const q: PagedQuery<Row> = {
      order(column) {
        orders.push(column);
        return q;
      },
      range: async () => ({ data: [], error: null }),
    };
    await fetchAllRows(() => q, { order: [{ column: "visit_id" }], unique: ["visit_id", "user_id"] });
    expect(orders).toEqual(["visit_id", "user_id"]);
  });

  it("途中のページで失敗したら、その誤りを投げる(部分的な一覧を返さない)", async () => {
    const { fake, query } = table();
    fake.failNext("items", "select");
    await expect(fetchAllRows(query)).rejects.toMatchObject({ message: expect.stringContaining("Failed to fetch") });
  });
});
