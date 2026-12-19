import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, type FakeSupabase } from "@note/core/platform/testing/fakeSupabase";

const state = vi.hoisted(() => ({ fake: null as unknown as { client: unknown } }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.fake.client }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { addItem } from "./items";

let fake: FakeSupabase;
let seq = 0;

beforeEach(() => {
  seq = 0;
  fake = createFakeSupabase({
    tables: {
      ie_items: { keys: [["id"]] },
      ie_checks: {
        keys: [["id"], ["item_id", "year", "sort"]],
        defaults: { id: () => `c${++seq}`, done_on: () => null, done_by: () => null },
        refs: [{ column: "item_id", table: "ie_items", to: "id", onDelete: "cascade" }],
      },
    },
  });
  state.fake = fake;
});

const input = { id: "item-1", title: "エアコンの掃除", month: 6, checks: ["フィルター", "室外機"] };

describe("addItem: 途中で失敗してからやり直す(#487)", () => {
  it("チェックの書き込みで通信が切れたら、足した項目を消す。やり直すと、項目1つとチェックがそろう", async () => {
    fake.failNext("ie_checks", "insert");
    await expect(addItem(input, 2026)).rejects.toBeTruthy();
    expect(fake.rows("ie_items")).toEqual([]);

    const item = await addItem(input, 2026);
    expect(item.id).toBe("item-1");
    expect(fake.rows("ie_items")).toHaveLength(1);
    expect(fake.rows("ie_checks").map((c) => c.text)).toEqual(["フィルター", "室外機"]);
  });

  it("戻すのにも失敗して項目が残っていても、やり直しで二重にならない(入力を直していれば、それに合わせる)", async () => {
    fake.failNext("ie_checks", "insert", { afterWrite: true });
    fake.failNext("ie_items", "delete");
    await expect(addItem(input, 2026)).rejects.toBeTruthy();
    expect(fake.rows("ie_items")).toHaveLength(1);
    expect(fake.rows("ie_checks")).toHaveLength(2);

    const item = await addItem({ ...input, title: "エアコン掃除", checks: ["フィルター"] }, 2026);
    expect(fake.rows("ie_items")).toEqual([{ id: "item-1", title: "エアコン掃除", month: 6 }]);
    expect(fake.rows("ie_checks").map((c) => c.text)).toEqual(["フィルター"]);
    expect(item.checks.map((c) => c.text)).toEqual(["フィルター"]);
  });

  it("id を渡さないときは、これまでどおり新しい id で足す", async () => {
    const item = await addItem({ ...input, id: undefined }, 2026);
    expect(item.id).toMatch(/[0-9a-f-]{36}/);
  });
});
