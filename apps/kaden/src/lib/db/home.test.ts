import { describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "@note/core/platform/testing/fakeSupabase";

// 1回に返る行数の上限(Supabase の max_rows。既定 1000)を超えても、一覧が欠けないこと(#490)。
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.client }));

import { loadHome } from "./home";

describe("loadHome(#490)", () => {
  it("できごと・写真が 1000 行を超えても、すべて読む", async () => {
    const fake = createFakeSupabase({ maxRows: 1000, unstableTies: true });
    fake.rows("kaden_homes").push({ id: "h1", name: "家", president: "", family: [], wage: 0, created_at: "2026-01-01T00:00:00Z" });
    fake.rows("kaden_appliances").push({ id: "a1", home_id: "h1", no: 1, kind: "aircon", name: "エアコン", maker: "", model: "", year: null, usage: null, room: null });
    for (let i = 0; i < 1100; i++) {
      fake.rows("kaden_events").push({ id: `e${String(i).padStart(4, "0")}`, home_id: "h1", appliance_id: "a1", kind: "care", date: "2026-01-01", memo: "", amount: null, shop: "", care_key: null, warranty_until: null, created_at: "2026-01-01T00:00:00Z" });
      fake.rows("kaden_event_photos").push({ id: `ph${i}`, home_id: "h1", event_id: `e${String(i).padStart(4, "0")}`, path: `u/${i}.jpg`, created_at: "2026-01-01T00:00:00Z" });
    }
    state.client = fake.client;
    const loaded = await loadHome();
    expect(loaded!.state.photos).toHaveLength(1100);
    expect(new Set(loaded!.state.photos.map((p) => p.id)).size).toBe(1100);
    expect(loaded!.state.events).toHaveLength(1100);
  });
});
