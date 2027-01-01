import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, type FakeSupabase } from "@note/core/platform/testing/fakeSupabase";

// レシピを足す・直す・消す、スクショ、記録の取り消し(#706)。記録の保存は recipes.test.ts。
const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => state.client }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));
vi.mock("@/lib/images", () => ({
  PHOTO_MAX_SIDE: 1280,
  SHOT_MAX_SIDE: 1600,
  resizeImage: vi.fn(async () => ({ blob: new Blob(["x"]), width: 10, height: 20 })),
}));

import { BUILTINS, withBuiltins } from "@/lib/builtins";
import { MAX_SHOTS, type Log, type Recipe, type RecipeInput } from "@/lib/recipes";
import { addShots, createRecipe, deleteRecipe, ensureRecipeRow, listRecipes, PHOTO_BUCKET, removeShot, setBestVersion, setHidden, undoRecord, updateRecipe } from "./recipes";

let fake: FakeSupabase;
const input = (over: Partial<RecipeInput> = {}): RecipeInput => ({ name: " 肉じゃが ", category: "main", body: "じゃがいも", url: "", source: "", ...over });
const file = () => new File(["x"], "a.png", { type: "image/png" });

beforeEach(() => {
  const toRecipe = { column: "recipe_id", table: "gohan_recipes", to: "id", onDelete: "cascade" } as const;
  fake = createFakeSupabase({
    tables: {
      gohan_recipes: { keys: [["id"], ["created_by", "builtin_key"]], defaults: { created_by: () => "me", best_version: () => 1, next_note: () => "", hidden: () => false } },
      gohan_versions: { keys: [["recipe_id", "n"]], defaults: { created_by: () => "me", base: () => null, edits: () => [] }, refs: [toRecipe] },
      gohan_shots: { keys: [["id"]], refs: [toRecipe] },
      gohan_logs: { keys: [["id"]], refs: [toRecipe] },
    },
  });
  state.client = fake.client;
});

describe("レシピを足す・直す", () => {
  it("足すと、レシピと版1ができる", async () => {
    await createRecipe("r1", 21, input({ url: " https://example.com/a " }));
    expect(fake.rows("gohan_recipes")).toEqual([expect.objectContaining({ id: "r1", no: 21, name: "肉じゃが", url: "https://example.com/a" })]);
    expect(fake.rows("gohan_versions")).toEqual([expect.objectContaining({ recipe_id: "r1", n: 1 })]);
  });

  it("応答だけ失われたあとのやり直しは、二重に足さず、いまの入力に直す", async () => {
    fake.failNext("gohan_recipes", "insert", { afterWrite: true });
    await expect(createRecipe("r1", 21, input())).rejects.toBeTruthy();
    await createRecipe("r1", 21, input({ name: "新じゃがの肉じゃが" }));
    expect(fake.rows("gohan_recipes").map((r) => r.name)).toEqual(["新じゃがの肉じゃが"]);
    expect(fake.rows("gohan_versions")).toHaveLength(1);
  });

  it("版1だけ作れなかったら失敗を返し、やり直すと版1がそろう", async () => {
    fake.failNext("gohan_versions", "insert");
    await expect(createRecipe("r1", 21, input())).rejects.toBeTruthy();
    await createRecipe("r1", 21, input());
    expect(fake.rows("gohan_recipes")).toHaveLength(1);
    expect(fake.rows("gohan_versions")).toHaveLength(1);
  });

  it("料理名が空なら、何も書き込まない", async () => {
    await expect(createRecipe("r1", 21, input({ name: " " }))).rejects.toThrow("料理名を入れてください");
    await expect(updateRecipe("r1", input({ name: "" }))).rejects.toThrow("料理名を入れてください");
    expect(fake.calls).toEqual([]);
  });

  it("消されていた(見られなくなった)レシピを直そうとしたら、成功にせず知らせる", async () => {
    await expect(updateRecipe("gone", input())).rejects.toThrow("このレシピは見つかりませんでした");
    await expect(setHidden("gone", true)).rejects.toThrow("このレシピは見つかりませんでした");
    await expect(setBestVersion("gone", 2)).rejects.toThrow("このレシピは見つかりませんでした");
  });

  it("はじめの料理は、書き込むときに1度だけ行を作る。2度目は同じ行を使う", async () => {
    const builtin = withBuiltins([]).find((r) => r.builtinKey === BUILTINS[0]!.key)!;
    expect(builtin.virtual).toBe(true);
    const first = await ensureRecipeRow(builtin);
    expect(await ensureRecipeRow(builtin)).toBe(first);
    expect(fake.rows("gohan_recipes")).toHaveLength(1);
    expect(fake.rows("gohan_versions")).toHaveLength(1);
  });
});

describe("スクショ", () => {
  beforeEach(() => createRecipe("r1", 21, input()));

  it("自分のフォルダに置いて行を足す。1品の上限を超えた分は足さない", async () => {
    expect(await addShots("r1", MAX_SHOTS - 1, [file(), file()])).toBe(1);
    expect(await addShots("r1", MAX_SHOTS, [file()])).toBe(0);
    const [shot] = fake.rows("gohan_shots");
    expect(shot).toMatchObject({ recipe_id: "r1", image_path: `me/r1/${shot!.id}.jpg`, width: 10, height: 20 });
    expect([...fake.files(PHOTO_BUCKET)]).toEqual([shot!.image_path]);
  });

  it("行を足せなかったら、置いた写真を消す。家族が先に足して上限に達していたら、その理由を知らせる", async () => {
    fake.failNext("gohan_shots", "insert", { error: { message: "gohan_shot_limit" } });
    await expect(addShots("r1", 0, [file()])).rejects.toThrow(`スクショは1品${MAX_SHOTS}枚までです`);
    expect([...fake.files(PHOTO_BUCKET)]).toEqual([]);
  });

  it("行を消せなかったら、写真も残す。行を消せたら、写真の実体を消せなくても成功にする(サーバーが後で消す。#732)", async () => {
    await addShots("r1", 0, [file()]);
    const { id, image_path } = fake.rows("gohan_shots")[0] as { id: string; image_path: string };
    const shot = { id, path: image_path, width: 10, height: 20 };
    fake.failNext("gohan_shots", "delete");
    await expect(removeShot(shot)).rejects.toBeTruthy();
    expect(fake.rows("gohan_shots")).toHaveLength(1);
    expect([...fake.files(PHOTO_BUCKET)]).toEqual([image_path]);

    fake.failNext(PHOTO_BUCKET, "remove");
    await removeShot(shot);
    expect(fake.rows("gohan_shots")).toEqual([]);
  });
});

describe("消す・取り消す", () => {
  const log = (over: Partial<Log> = {}): Log => ({ id: "l1", recipeId: "r1", version: 1, madeOn: "2026-12-19", ratings: {}, reactions: {}, photoPath: null, createdAt: "2026-12-19T00:00:00Z", ...over });

  /** 版1・版2と、版2の写真つきの記録があるレシピ。 */
  async function seed(): Promise<{ recipe: Recipe; log: Log }> {
    await createRecipe("r1", 21, input());
    fake.rows("gohan_versions").push({ recipe_id: "r1", n: 2, base: 1, change: "砂糖 → 少し", edits: [], created_by: "me" });
    const l = log({ version: 2, photoPath: "me/r1/l1.jpg" });
    fake.rows("gohan_logs").push({ id: l.id, recipe_id: "r1", version: 2, photo_path: l.photoPath });
    fake.files(PHOTO_BUCKET).add(l.photoPath!);
    const [recipe] = await listRecipes();
    return { recipe: { ...recipe!, versions: [{ n: 1, base: null, change: "はじめの作り方", edits: [] }, { n: 2, base: 1, change: "砂糖 → 少し", edits: [] }] }, log: l };
  }

  it("レシピを消すと、版・記録・写真も消える。ほかのレシピの写真は消さない", async () => {
    const { recipe, log: l } = await seed();
    fake.files(PHOTO_BUCKET).add("me/r2/x.jpg");
    await deleteRecipe(recipe, [l, log({ id: "x", recipeId: "r2", photoPath: "me/r2/x.jpg" })]);
    expect(fake.rows("gohan_recipes")).toEqual([]);
    expect(fake.rows("gohan_logs")).toEqual([]);
    expect([...fake.files(PHOTO_BUCKET)]).toEqual(["me/r2/x.jpg"]);
  });

  it("レシピの行を消せなかったら、写真も残して失敗を返す(#732)", async () => {
    const { recipe, log: l } = await seed();
    fake.failNext("gohan_recipes", "delete");
    await expect(deleteRecipe(recipe, [l])).rejects.toBeTruthy();
    expect(fake.rows("gohan_recipes")).toHaveLength(1);
    expect([...fake.files(PHOTO_BUCKET)]).toEqual([l.photoPath]);
  });

  it("もう無い・消せない行だったら、写真に触れない", async () => {
    const { recipe, log: l } = await seed();
    await deleteRecipe({ ...recipe, id: "other" }, [{ ...l, recipeId: "other" }]);
    await undoRecord(recipe, [l], { ...l, id: "other" });
    expect([...fake.files(PHOTO_BUCKET)]).toEqual([l.photoPath]);
  });

  it("まだ行の無いはじめの料理は、サーバーに触れない", async () => {
    await deleteRecipe(withBuiltins([])[0]!, []);
    expect(fake.calls).toEqual([]);
  });

  it("記録を取り消すと、写真と、その記録で作った版も消える", async () => {
    const { recipe, log: l } = await seed();
    await undoRecord(recipe, [l], l);
    expect(fake.rows("gohan_logs")).toEqual([]);
    expect(fake.rows("gohan_versions").map((v) => v.n)).toEqual([1]);
    expect([...fake.files(PHOTO_BUCKET)]).toEqual([]);
  });

  it("ほかの記録も使っている版は残す", async () => {
    const { recipe, log: l } = await seed();
    await undoRecord(recipe, [l, log({ id: "l2", version: 2 })], l);
    expect(fake.rows("gohan_versions").map((v) => v.n)).toEqual([1, 2]);
  });

  it("記録の行を消せなかったら、写真も版も消さずに失敗を返す(#732)", async () => {
    const { recipe, log: l } = await seed();
    fake.failNext("gohan_logs", "delete");
    await expect(undoRecord(recipe, [l], l)).rejects.toBeTruthy();
    expect(fake.rows("gohan_logs")).toHaveLength(1);
    expect([...fake.files(PHOTO_BUCKET)]).toEqual([l.photoPath]);
    expect(fake.rows("gohan_versions").map((v) => v.n)).toEqual([1, 2]);
  });
});
