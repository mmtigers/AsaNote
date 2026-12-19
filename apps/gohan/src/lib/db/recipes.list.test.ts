import { describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "@note/core/platform/testing/fakeSupabase";

// 1回に返る行数の上限(Supabase の max_rows。既定 1000)を超えても、一覧が欠けないこと(#490)。
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.client }));

import { listLogs } from "./recipes";

describe("listLogs(#490)", () => {
  it("1000 行を超える記録を、欠けず重ならずに作った日の古い順で返す(最新の記録が消えない)", async () => {
    const fake = createFakeSupabase({ maxRows: 1000, unstableTies: true });
    for (let i = 0; i < 1600; i++) {
      fake.rows("gohan_logs").push({
        id: `l${String(i).padStart(4, "0")}`, recipe_id: "r1", version: 1, made_on: `2025-${String((i % 12) + 1).padStart(2, "0")}-01`,
        ratings: {}, reactions: {}, photo_path: null, created_at: "2026-01-01T00:00:00Z",
      });
    }
    fake.rows("gohan_logs").push({ id: "newest", recipe_id: "r1", version: 1, made_on: "2026-12-19", ratings: {}, reactions: {}, photo_path: null, created_at: "2026-12-19T00:00:00Z" });
    state.client = fake.client;
    const logs = await listLogs();
    expect(logs).toHaveLength(1601);
    expect(new Set(logs.map((l) => l.id)).size).toBe(1601);
    expect(logs.at(-1)!.id).toBe("newest");
  });
});
