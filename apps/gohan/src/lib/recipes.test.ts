import { describe, expect, it } from "vitest";
import { BUILTINS, builtinIdOf, builtinKeyOfId, withBuiltins } from "./builtins";
import {
  filterRecipes,
  level,
  nextNo,
  normalizeEdits,
  notebook,
  planRecord,
  sortRecipes,
  timesMade,
  validateRecipeInput,
  validateRecordEdits,
  versionPath,
  versionToRemoveOnUndo,
  type Log,
  type Recipe,
  type Version,
} from "./recipes";

function recipe(over: Partial<Recipe> = {}): Recipe {
  return {
    id: "r1",
    builtinKey: null,
    no: 21,
    name: "肉じゃが",
    category: "main",
    body: "",
    url: null,
    source: "",
    best: 1,
    next: "",
    hidden: false,
    versions: [{ n: 1, base: null, change: "本のとおり", edits: [] }],
    shots: [],
    virtual: false,
    ...over,
  };
}

const V1: Version = { n: 1, base: null, change: "本のとおり", edits: [] };

let seq = 0;
function log(over: Partial<Log> = {}): Log {
  seq += 1;
  return { id: `l${seq}`, recipeId: "r1", version: 1, madeOn: "2026-12-01", ratings: {}, reactions: {}, photoPath: null, createdAt: `2026-12-01T00:00:${String(seq).padStart(2, "0")}Z`, ...over };
}

// 見本の肉じゃが(docs/mock.html と同じ): v2 で しょうゆ 3→2.5、みりん少し増やす。
const v2: Version = {
  n: 2,
  base: 1,
  change: "しょうゆ 大さじ2.5、みりん 少し増やす",
  edits: [{ item: "しょうゆ", from: "大さじ3", to: "大さじ2.5" }, { item: "みりん", to: "少し増やす" }],
};

/** 記録を1つ足したときの状態を返す(画面と DB がすることを、計算だけで再現する)。 */
function applyRecord(r: Recipe, input: Parameters<typeof planRecord>[1]): Recipe {
  const plan = planRecord(r, input);
  return {
    ...r,
    versions: plan.newVersion ? [...r.versions, plan.newVersion] : r.versions,
    best: plan.promote && plan.newVersion ? plan.newVersion.n : r.best,
  };
}

describe("ノートの書き込み(定番までの道筋だけ)", () => {
  it("点検で見つけた不具合: 「いまいち」の変更は、後で別の変更が定番になってもノートに載らない", () => {
    let r = recipe({ versions: [V1, v2], best: 2 });
    r = applyRecord(r, { version: 2, edits: [{ item: "砂糖", to: "多め" }], ratings: { mom: "meh" } });
    expect(r.best).toBe(2);
    r = applyRecord(r, { version: 2, edits: [{ item: "塩", to: "少なめ" }], ratings: { mom: "again" } });
    expect(r.best).toBe(4);
    expect(versionPath(r).map((v) => v.n)).toEqual([1, 2, 4]);
    const { rows } = notebook(r);
    expect(rows.map((x) => x.item)).toEqual(["しょうゆ", "みりん", "塩"]);
    expect(rows.find((x) => x.item === "砂糖")).toBeUndefined();
  });

  it("同じ材料を何度も変えたら、線を引く前の分量は1つ前の値、赤は最後の値", () => {
    let r = recipe({ versions: [V1, v2], best: 2 });
    r = applyRecord(r, { version: 2, edits: [{ item: "しょうゆ", to: "大さじ2" }], ratings: { dad: "again" } });
    const row = notebook(r).rows.find((x) => x.item === "しょうゆ");
    expect(row).toEqual({ item: "しょうゆ", from: "大さじ2.5", to: "大さじ2" });
  });

  it("材料を書かなかった変更は、メモとして残る", () => {
    const r = applyRecord(recipe(), { version: 1, edits: [{ item: "", to: "長めに煮た" }], ratings: { mom: "again" } });
    expect(notebook(r)).toEqual({ rows: [], memos: ["長めに煮た"] });
  });

  it("古い版から変えると、そこから枝分かれする(定番が変わればノートもその枝だけ)", () => {
    let r = recipe({ versions: [V1, v2], best: 2 });
    r = applyRecord(r, { version: 1, edits: [{ item: "砂糖", to: "控えめ" }], ratings: { mom: "again" } });
    expect(r.versions.at(-1)).toMatchObject({ n: 3, base: 1 });
    expect(notebook(r).rows.map((x) => x.item)).toEqual(["砂糖"]);
  });

  it("壊れたデータ(元の版が輪になっている)でも止まる", () => {
    const r = recipe({ versions: [{ n: 2, base: 3, change: "", edits: [] }, { n: 3, base: 2, change: "", edits: [] }], best: 2 });
    expect(versionPath(r).map((v) => v.n)).toEqual([3, 2]);
  });
});

describe("記録の計画(自動で定番)", () => {
  it("変えた点が無ければ、版は増えず、作った版の記録だけ", () => {
    expect(planRecord(recipe(), { version: 1, edits: [{ item: "", to: "  " }], ratings: { mom: "again" } })).toEqual({ newVersion: null, version: 1, promote: false });
  });

  it("新しい版に「また作る」が付いたら定番になる。付かなければ版だけ増える", () => {
    expect(planRecord(recipe(), { version: 1, edits: [{ item: "塩", to: "少なめ" }], ratings: { mom: "ok", dad: "again" } }).promote).toBe(true);
    const plan = planRecord(recipe(), { version: 1, edits: [{ item: "塩", to: "少なめ" }], ratings: { mom: "ok" } });
    expect(plan).toMatchObject({ version: 2, promote: false, newVersion: { n: 2, base: 1, change: "塩 少なめ" } });
  });

  it("番号は、消した版があっても今ある最大の次", () => {
    const r = recipe({ versions: [V1, { ...v2, n: 5, base: 1 }] });
    expect(planRecord(r, { version: 5, edits: [{ item: "", to: "x" }], ratings: {} }).version).toBe(6);
  });
});

describe("記録の取り消しで消す版", () => {
  const base = recipe({ versions: [V1, v2, { n: 3, base: 2, change: "", edits: [{ to: "x" }] }], best: 3 });

  it("その記録で作られ、ほかで使われていない版は消す", () => {
    const l = log({ version: 3 });
    expect(versionToRemoveOnUndo(base, [l], l)).toBe(3);
  });
  it("ほかの記録が使っている版は残す", () => {
    const l = log({ version: 3 });
    expect(versionToRemoveOnUndo(base, [l, log({ version: 3 })], l)).toBeNull();
  });
  it("ほかの版の元になっている版は残す", () => {
    const l = log({ version: 2 });
    expect(versionToRemoveOnUndo(base, [l], l)).toBeNull();
  });
  it("v1 は消さない", () => {
    const l = log({ version: 1 });
    expect(versionToRemoveOnUndo(base, [l], l)).toBeNull();
  });
});

describe("レベル・回数・並び", () => {
  it("レベルは「また作る」が付いた記録の数(版の番号ではない)", () => {
    const logs = [log({ ratings: { mom: "meh" } }), log({ ratings: { mom: "again", dad: "again" } }), log({ ratings: { dad: "again" } }), log({ recipeId: "x", ratings: { mom: "again" } })];
    expect(level("r1", logs)).toBe(2);
    expect(timesMade("r1", logs)).toBe(3);
  });

  it("よく作る順・最近作った順・番号順(同じなら番号順)", () => {
    const a = recipe({ id: "a", no: 3 });
    const b = recipe({ id: "b", no: 1 });
    const c = recipe({ id: "c", no: 2 });
    const logs = [log({ recipeId: "a", madeOn: "2026-11-01" }), log({ recipeId: "a", madeOn: "2026-11-02" }), log({ recipeId: "c", madeOn: "2026-12-01" })];
    expect(sortRecipes([a, b, c], logs, "count").map((r) => r.id)).toEqual(["a", "c", "b"]);
    expect(sortRecipes([a, b, c], logs, "recent").map((r) => r.id)).toEqual(["c", "a", "b"]);
    expect(sortRecipes([a, b, c], logs, "no").map((r) => r.id)).toEqual(["b", "c", "a"]);
  });

  it("検索はひらがな・カタカナ・空白の違いを気にせず、隠した料理は出し入れできる", () => {
    const list = [recipe({ id: "a", name: "ハンバーグ" }), recipe({ id: "b", name: "煮込み はんばーぐ", hidden: true }), recipe({ id: "c", name: "カレー" })];
    expect(filterRecipes(list, "はんば", false).map((r) => r.id)).toEqual(["a"]);
    expect(filterRecipes(list, "ハンバーグ", true).map((r) => r.id)).toEqual(["a", "b"]);
    expect(filterRecipes(list, "", false).map((r) => r.id)).toEqual(["a", "c"]);
  });

  it("自分で足すレシピの番号は21から、消しても詰めない", () => {
    expect(nextNo([{ no: 1 }, { no: 20 }])).toBe(21);
    expect(nextNo([{ no: 1 }, { no: 25 }])).toBe(26);
  });
});

describe("はじめの20品", () => {
  it("20品で、番号は1〜20、key は重ならない", () => {
    expect(BUILTINS).toHaveLength(20);
    expect(BUILTINS.map((b) => b.no)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(new Set(BUILTINS.map((b) => b.key)).size).toBe(20);
  });
  it("行が無いものは virtual で足し、家族の誰かが行を作っていれば重ねない", () => {
    const list = withBuiltins([recipe({ id: "row", builtinKey: "nikujaga", no: 1 })]);
    expect(list).toHaveLength(20);
    expect(list.filter((r) => r.name === "肉じゃが")).toHaveLength(1);
    expect(list.filter((r) => r.virtual)).toHaveLength(19);
  });
  it("virtual の id と key の行き来", () => {
    expect(builtinKeyOfId(builtinIdOf("curry"))).toBe("curry");
    expect(builtinKeyOfId("builtin:unknown")).toBeNull();
    expect(builtinKeyOfId("1234")).toBeNull();
  });
});

describe("入力の検査", () => {
  it("料理名は必須で50文字まで、リンクは http(s) だけ", () => {
    const ok = { name: "筑前煮", category: "main" as const, body: "", url: "", source: "" };
    expect(validateRecipeInput(ok)).toBeNull();
    expect(validateRecipeInput({ ...ok, name: "  " })).toMatch("料理名");
    expect(validateRecipeInput({ ...ok, name: "あ".repeat(51) })).toMatch("50文字");
    expect(validateRecipeInput({ ...ok, url: "javascript:alert(1)" })).toMatch("リンク");
    expect(validateRecipeInput({ ...ok, url: "https://example.com/r" })).toBeNull();
  });
  it("材料だけ書いて「どう変えた」が空なら止める", () => {
    expect(validateRecordEdits([{ item: "塩", to: "" }])).toMatch("どう変えた");
    expect(validateRecordEdits([{ item: "", to: "" }])).toBeNull();
    expect(normalizeEdits([{ item: " 塩 ", to: " 少なめ " }, { item: "", to: "" }])).toEqual([{ item: "塩", to: "少なめ" }]);
  });
});
