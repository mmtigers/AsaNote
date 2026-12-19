import { describe, expect, it } from "vitest";
import { deleteRecipeMessage, undoRecordMessage } from "./deleteMessages";
import type { Log, Recipe } from "./recipes";

const log = (over: Partial<Log> = {}): Log => ({
  id: "l1",
  recipeId: "r1",
  version: 1,
  madeOn: "2026-12-03",
  ratings: {},
  reactions: {},
  photoPath: null,
  createdAt: "2026-12-03T10:00:00Z",
  ...over,
});

const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: "r1",
  builtinKey: null,
  no: 1,
  name: "筑前煮",
  category: "main",
  body: "",
  url: null,
  source: "",
  best: 1,
  next: "",
  hidden: false,
  versions: [{ n: 1, base: null, change: "", edits: [] }],
  shots: [],
  ...over,
} as Recipe);

describe("取り消す・消す前の確認文(#516)", () => {
  it("記録の取り消し: 日付・写真・この記録で作った版を書く", () => {
    const r = recipe({ versions: [{ n: 1, base: null, change: "", edits: [] }, { n: 3, base: 1, change: "", edits: [] }] });
    const l = log({ version: 3, photoPath: "p.jpg" });
    expect(undoRecordMessage(r, [l], l)).toBe("12/3 の記録を取り消します。写真と、この記録で作った v3 も消えます。元に戻せません。");
    expect(undoRecordMessage(recipe(), [log()], log())).toBe("12/3 の記録を取り消します。元に戻せません。");
  });

  it("レシピの削除: 記録・版・写真が一緒に消えることを書く", () => {
    const r = recipe({ versions: [{ n: 1, base: null, change: "", edits: [] }, { n: 2, base: 1, change: "", edits: [] }] });
    expect(deleteRecipeMessage(r, [log(), log({ id: "l2", photoPath: "p.jpg" })])).toBe("「筑前煮」のレシピを消します。記録2件・版2つ・写真も一緒に消えます。元に戻せません。");
    expect(deleteRecipeMessage(recipe(), [])).toBe("「筑前煮」のレシピを消します。元に戻せません。");
  });
});
