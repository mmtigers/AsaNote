import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, type FakeSupabase } from "@note/core/platform/testing/fakeSupabase";

// 記録・お酒を直す(#599)。直すのは決めた列だけ(どのお酒の記録か・誰の記録かは変えない)。
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.client }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { setTastingPhoto, updateDrink, updateTasting } from "./drinks";

let fake: FakeSupabase;

const drinkRow = {
  id: "d1",
  created_by: "me",
  kind: "sake",
  name: "山の雫",
  wine_color: null,
  origin_country: "392",
  origin_pref: "15",
  origin_region: null,
  shared: false,
  created_at: "2026-12-01T00:00:00Z",
};
const tastingRow = {
  id: "t1",
  drink_id: "d1",
  created_by: "me",
  tasted_on: "2026-12-05",
  rating: 2,
  body: 3,
  axis: 3,
  cups: 1,
  scene: "home",
  memo: "まあまあ",
  photo_path: "me/d1/t1.jpg",
  created_at: "2026-12-05T10:00:00Z",
};

beforeEach(() => {
  fake = createFakeSupabase({ tables: { osake_drinks: { keys: [["id"]] }, osake_tastings: { keys: [["id"]] } } });
  state.client = fake.client;
  fake.rows("osake_drinks").push({ ...drinkRow });
  fake.rows("osake_tastings").push({ ...tastingRow });
});

describe("updateDrink(#599)", () => {
  it("名前・種類・産地を直し、直したお酒を返す", async () => {
    const saved = await updateDrink("d1", { kind: "wine", name: "  丘の赤 ", wineColor: "red", origin: { country: "250", pref: null, region: "ボルドー" } });
    expect(saved).toMatchObject({ id: "d1", kind: "wine", name: "丘の赤", wineColor: "red", origin: { country: "250", pref: null, region: "ボルドー" } });
    expect(fake.rows("osake_drinks")[0]).toMatchObject({ name: "丘の赤", kind: "wine", wine_color: "red", origin_pref: null });
    // 共有や持ち主は送らない(列の権限で直せない列)。
    const patch = fake.calls.find((c) => c.target === "osake_drinks" && c.op === "update")?.detail as Record<string, unknown>;
    expect(Object.keys(patch).sort()).toEqual(["kind", "name", "origin_country", "origin_pref", "origin_region", "wine_color"]);
  });

  it("ワイン以外では色を外し、日本以外では県を外す(DB の制約に合わせる)", async () => {
    const saved = await updateDrink("d1", { kind: "beer", name: "麦", wineColor: "red", origin: { country: "276", pref: "15", region: null } });
    expect(saved.wineColor).toBeNull();
    expect(saved.origin.pref).toBeNull();
  });

  it("失敗したら投げる", async () => {
    fake.failNext("osake_drinks", "update");
    await expect(updateDrink("d1", { kind: "sake", name: "x", wineColor: null, origin: { country: "392", pref: null, region: null } })).rejects.toBeTruthy();
  });
});

describe("updateTasting(#599)", () => {
  const changes = { tastedOn: "2026-12-04", rating: 1 as const, body: 4 as const, axis: 2 as const, cups: 2 as const, scene: "out" as const, memo: "  おいしい " };

  it("飲んだ日・評価・味・量・場所・ひとことを直す。写真を渡さなければ写真はそのまま", async () => {
    const saved = await updateTasting("t1", changes);
    expect(saved).toMatchObject({ id: "t1", drinkId: "d1", tastedOn: "2026-12-04", rating: 1, body: 4, axis: 2, cups: 2, scene: "out", memo: "おいしい", photoPath: "me/d1/t1.jpg" });
    const patch = fake.calls.find((c) => c.target === "osake_tastings" && c.op === "update")?.detail as Record<string, unknown>;
    expect(patch).not.toHaveProperty("photo_path");
    expect(patch).not.toHaveProperty("drink_id");
  });

  it("写真に null を渡すと、行から写真を外す。ひとことが空なら null", async () => {
    const saved = await updateTasting("t1", { ...changes, memo: "  " }, null);
    expect(saved.photoPath).toBeNull();
    expect(saved.memo).toBeNull();
  });

  it("setTastingPhoto は写真の欄だけを変える", async () => {
    await updateTasting("t1", changes, null);
    const saved = await setTastingPhoto("t1", "me/d1/t1.jpg");
    expect(saved.photoPath).toBe("me/d1/t1.jpg");
    expect(saved.rating).toBe(1);
  });

  it("直せる行が無い(見つからない・権限が無い)ときは投げる", async () => {
    await expect(updateTasting("other", changes)).rejects.toBeTruthy();
  });
});
