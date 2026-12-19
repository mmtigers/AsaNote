import { describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "@note/core/platform/testing/fakeSupabase";

// 1回に返る行数の上限(Supabase の max_rows。既定 1000)を超えても、一覧が欠けないこと(#490)。
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.client }));

import { listTastings } from "./drinks";

describe("listTastings(#490)", () => {
  it("1000 行を超える記録を、欠けず重ならずに返す", async () => {
    const fake = createFakeSupabase({ maxRows: 1000, unstableTies: true });
    for (let i = 0; i < 1100; i++) {
      fake.rows("osake_tastings").push({
        id: `t${String(i).padStart(4, "0")}`, drink_id: "d1", created_by: "me", tasted_on: "2026-01-01", rating: 1, body: 1, axis: 1, cups: 1, scene: "home",
        memo: null, photo_path: null, created_at: "2026-01-01T00:00:00Z",
      });
    }
    state.client = fake.client;
    const tastings = await listTastings();
    expect(tastings).toHaveLength(1100);
    expect(new Set(tastings.map((t) => t.id)).size).toBe(1100);
  });
});
