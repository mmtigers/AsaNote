import { describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "@note/core/platform/testing/fakeSupabase";

// 1回に返る行数の上限(Supabase の max_rows。既定 1000)を超えても、一覧が欠けないこと(#490)。
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.client }));

import { loadItems } from "./items";

describe("loadItems(#490)", () => {
  it("1000 件を超える項目も、すべて返す", async () => {
    const fake = createFakeSupabase({ maxRows: 1000, unstableTies: true });
    for (let i = 0; i < 1100; i++) fake.rows("ie_items").push({ id: `i${String(i).padStart(4, "0")}`, title: "掃除", month: (i % 12) + 1, created_at: "2026-01-01T00:00:00Z", ie_checks: [], ie_memos: [] });
    state.client = fake.client;
    const items = await loadItems(2026);
    expect(items).toHaveLength(1100);
    expect(new Set(items.map((i) => i.id)).size).toBe(1100);
    expect(fake.calls[0]).toMatchObject({ target: "ie_roll_year", op: "rpc" });
  });
});
