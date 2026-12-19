import { describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "@note/core/platform/testing/fakeSupabase";

// 1回に返る行数の上限(Supabase の max_rows。既定 1000)を超えても、一覧が欠けないこと(#490)。
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.client }));

import { listPlaces } from "./places";

describe("listPlaces(#490)", () => {
  it("場所・記録・評価・子ども・写真が 1000 行を超えても、欠けず重ならずに返す(同じ日時の行が多くても)", async () => {
    const fake = createFakeSupabase({ maxRows: 1000, unstableTies: true });
    const at = "2026-01-01T00:00:00Z";
    for (let i = 0; i < 1200; i++) {
      const p = `p${String(i).padStart(4, "0")}`;
      const v = `v${String(i).padStart(4, "0")}`;
      fake.rows("tabi_places").push({ id: p, created_by: "me", name: p, country: "JP", pref: "13", city: null, city_code: null, g_place_id: null, wanted: false, want_note: null, shared: false, created_at: at });
      fake.rows("tabi_visits").push({ id: v, place_id: p, created_by: "me", visited_on: "2026-01-01", with_whom: [], memo: null });
      fake.rows("tabi_ratings").push({ visit_id: v, user_id: "me", rating: 1, created_at: at });
      fake.rows("tabi_ratings").push({ visit_id: v, user_id: "family", rating: 3, created_at: at });
      fake.rows("tabi_visit_children").push({ visit_id: v, child_id: "c1" });
      fake.rows("tabi_visit_photos").push({ id: `ph${i}`, visit_id: v, path: `me/${p}/${v}/ph${i}.jpg`, position: 0, created_at: at });
    }
    state.client = fake.client;
    const places = await listPlaces();
    expect(places).toHaveLength(1200);
    const visits = places.flatMap((p) => p.visits);
    expect(visits).toHaveLength(1200);
    expect(visits.every((v) => v.ratings.me === 1 && v.ratings.family === 3 && v.childIds.length === 1 && v.photoPaths.length === 1)).toBe(true);
  });
});
