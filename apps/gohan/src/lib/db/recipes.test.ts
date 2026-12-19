import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, type FakeSupabase } from "@note/core/platform/testing/fakeSupabase";

const state = vi.hoisted(() => ({ fake: null as unknown as { client: unknown } }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.fake.client }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));
vi.mock("@/lib/images", () => ({
  PHOTO_MAX_SIDE: 1280,
  SHOT_MAX_SIDE: 1600,
  resizeImage: vi.fn(async () => ({ blob: new Blob(["x"]), width: 10, height: 10 })),
}));

import { saveRecord, type RecordValues } from "./recipes";
import type { RecordPlan } from "@/lib/recipes";

const RECIPE = "r1";
let fake: FakeSupabase;

function setup(userId = "me") {
  fake = createFakeSupabase({
    userId,
    tables: {
      gohan_recipes: { keys: [["id"]] },
      gohan_versions: {
        keys: [["recipe_id", "n"]],
        defaults: { created_by: () => userId, edits: () => [] },
        refs: [{ column: "recipe_id", table: "gohan_recipes", to: "id", onDelete: "cascade" }],
      },
      gohan_logs: {
        keys: [["id"]],
        defaults: { created_by: () => userId },
        refs: [
          { column: "recipe_id", table: "gohan_recipes", to: "id", onDelete: "cascade" },
          // 記録が指している版は消せない(schema の外部キー。既定の no action)。
          { column: ["recipe_id", "version"], table: "gohan_versions", to: ["recipe_id", "n"], onDelete: "restrict" },
        ],
      },
    },
  });
  state.fake = fake;
  fake.rows("gohan_recipes").push({ id: RECIPE, best_version: 1, next_note: "" });
  fake.rows("gohan_versions").push({ recipe_id: RECIPE, n: 1, base: null, change: "はじめの作り方", edits: [], created_by: "someone" });
}

const plan: RecordPlan = {
  newVersion: { n: 2, base: 1, change: "砂糖 → 大さじ1", edits: [{ item: "砂糖", to: "大さじ1" }] },
  version: 2,
  promote: true,
};
const values = (photo: File | null = null): RecordValues => ({
  id: "log-1",
  madeOn: "2026-12-19",
  ratings: { me: "again" },
  reactions: {},
  edits: [{ item: "砂糖", to: "大さじ1" }],
  next: "つぎは少なめ",
  photo,
});

beforeEach(() => {
  setup();
});

describe("saveRecord: 途中で失敗してからやり直す(#487)", () => {
  it("記録の書き込みで通信が切れたら、作った版を消す。やり直すと、版も記録も1つずつになる", async () => {
    fake.failNext("gohan_logs", "insert");
    await expect(saveRecord(RECIPE, plan, values())).rejects.toBeTruthy();
    expect(fake.rows("gohan_versions").map((v) => v.n)).toEqual([1]);
    expect(fake.rows("gohan_logs")).toEqual([]);

    await saveRecord(RECIPE, plan, values());
    expect(fake.rows("gohan_versions").map((v) => v.n)).toEqual([1, 2]);
    expect(fake.rows("gohan_logs").map((l) => l.id)).toEqual(["log-1"]);
    expect(fake.rows("gohan_recipes")[0]).toMatchObject({ best_version: 2, next_note: "つぎは少なめ" });
  });

  it("版を戻せなかった(通信が切れたまま)ときも、やり直すと「ほかの家族が…」と出さずに続けて記録する", async () => {
    fake.failNext("gohan_logs", "insert");
    fake.failNext("gohan_versions", "delete");
    await expect(saveRecord(RECIPE, plan, values())).rejects.toBeTruthy();
    expect(fake.rows("gohan_versions").map((v) => v.n)).toEqual([1, 2]);

    await saveRecord(RECIPE, plan, values());
    expect(fake.rows("gohan_versions").map((v) => v.n)).toEqual([1, 2]);
    expect(fake.rows("gohan_logs").map((l) => l.id)).toEqual(["log-1"]);
  });

  it("記録は書けたのに応答だけ失われたときも、版は消さず(記録が指している)、やり直しで二重にならない", async () => {
    fake.failNext("gohan_logs", "insert", { afterWrite: true });
    await expect(saveRecord(RECIPE, plan, values())).rejects.toBeTruthy();
    expect(fake.rows("gohan_versions").map((v) => v.n)).toEqual([1, 2]);
    expect(fake.rows("gohan_logs")).toHaveLength(1);

    await saveRecord(RECIPE, plan, values());
    expect(fake.rows("gohan_versions").map((v) => v.n)).toEqual([1, 2]);
    expect(fake.rows("gohan_logs")).toHaveLength(1);
  });

  it("写真の送信で失敗しても、版は残らない。やり直すと写真つきで1件だけ入る", async () => {
    const photo = new File(["x"], "a.jpg", { type: "image/jpeg" });
    fake.failNext("gohan-photos", "upload");
    await expect(saveRecord(RECIPE, plan, values(photo))).rejects.toBeTruthy();
    expect(fake.rows("gohan_versions").map((v) => v.n)).toEqual([1]);

    await saveRecord(RECIPE, plan, values(photo));
    expect(fake.rows("gohan_logs")).toEqual([expect.objectContaining({ id: "log-1", photo_path: `me/${RECIPE}/log-1.jpg` })]);
    expect([...fake.files("gohan-photos")]).toEqual([`me/${RECIPE}/log-1.jpg`]);
  });

  it("家族が同時に同じ番号の版を作っていたら、「ほかの家族が同時に記録しました」と知らせ、何も書かない", async () => {
    fake.rows("gohan_versions").push({ recipe_id: RECIPE, n: 2, base: 1, change: "塩 → 少し", edits: [{ item: "塩", to: "少し" }], created_by: "family" });
    await expect(saveRecord(RECIPE, plan, values())).rejects.toThrow("ほかの家族が同時に記録しました");
    expect(fake.rows("gohan_logs")).toEqual([]);
    expect(fake.rows("gohan_versions").filter((v) => v.n === 2)).toHaveLength(1);
  });

  it("同じ番号でも、家族が作った版なら(中身が同じでも)自分の前の試行とはみなさない", async () => {
    fake.rows("gohan_versions").push({ recipe_id: RECIPE, n: 2, base: 1, change: plan.newVersion!.change, edits: plan.newVersion!.edits, created_by: "family" });
    await expect(saveRecord(RECIPE, plan, values())).rejects.toThrow("ほかの家族が同時に記録しました");
  });
});
