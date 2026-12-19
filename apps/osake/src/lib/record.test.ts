import { describe, expect, it } from "vitest";
import {
  MAX_CANDIDATES,
  MAX_MEMO_LENGTH,
  MAX_NAME_LENGTH,
  draftFromTasting,
  drinkFieldsChanged,
  findSameDrink,
  nameCandidates,
  newDraft,
  originFor,
  sameNameOther,
  validateDraft,
  validateDraftField,
  validateEditDraftField,
  type RecordDraft,
} from "./record";
import { drink } from "./testData";
import { NO_ORIGIN, type Drink, type Tasting } from "./types";

const TODAY = "2026-12-12";
const ok = (over: Partial<RecordDraft> = {}): RecordDraft => ({
  ...newDraft(TODAY, "beer"),
  name: "夜更けのIPA",
  rating: 1,
  body: 4,
  axis: 5,
  ...over,
});

describe("newDraft", () => {
  it("飲んだ日は今日、量は1杯、場所は家。味と評価は選ぶまで空", () => {
    const d = newDraft(TODAY);
    expect(d).toMatchObject({ drinkId: null, tastedOn: TODAY, cups: 1, scene: "home", shared: false, rating: null, body: null, axis: null, memo: "" });
  });

  it("日本酒は、産地が日本から始まる。ほかの種類は産地なし", () => {
    expect(newDraft(TODAY, "sake").origin).toEqual({ country: "392", pref: null, region: null });
    expect(newDraft(TODAY, "wine").origin).toEqual(NO_ORIGIN);
  });
});

describe("originFor(種類を変えたときの産地)", () => {
  it("日本酒に変えると日本になる(都道府県は日本のときだけ残す)", () => {
    expect(originFor("sake", NO_ORIGIN)).toEqual({ country: "392", pref: null, region: null });
    expect(originFor("sake", { country: "392", pref: "15", region: null }).pref).toBe("15");
    expect(originFor("sake", { country: "250", pref: null, region: "ボルドー" })).toEqual({ country: "392", pref: null, region: null });
  });

  it("日本酒から別の種類に変えると、既定の「日本」は外す。選んだ産地は残す", () => {
    expect(originFor("wine", { country: "392", pref: null, region: null })).toEqual(NO_ORIGIN);
    expect(originFor("beer", { country: "392", pref: "13", region: null })).toEqual({ country: "392", pref: "13", region: null });
    expect(originFor("wine", { country: "250", pref: null, region: "ボルドー" }).region).toBe("ボルドー");
  });
});

describe("validateDraft", () => {
  it("そろっていれば保存できる", () => {
    expect(validateDraft(ok(), TODAY)).toBeNull();
  });

  it("名前は必須(空白だけも不可)。80文字まで", () => {
    expect(validateDraft(ok({ name: "" }), TODAY)).toMatch(/名前/);
    expect(validateDraft(ok({ name: "   " }), TODAY)).toMatch(/名前/);
    expect(validateDraft(ok({ name: "あ".repeat(MAX_NAME_LENGTH) }), TODAY)).toBeNull();
    expect(validateDraft(ok({ name: "あ".repeat(MAX_NAME_LENGTH + 1) }), TODAY)).toMatch(/文字以内/);
  });

  it("登録済みのお酒に足すときは、名前は要らない", () => {
    expect(validateDraft(ok({ drinkId: "d1", name: "" }), TODAY)).toBeNull();
  });

  it("評価・飲みごたえ・味は、選ぶまで保存できない", () => {
    expect(validateDraft(ok({ rating: null }), TODAY)).toMatch(/どうだった/);
    expect(validateDraft(ok({ body: null }), TODAY)).toMatch(/飲みごたえ/);
    expect(validateDraft(ok({ axis: null }), TODAY)).toMatch(/味/);
  });

  it("飲んだ日は今日まで", () => {
    expect(validateDraft(ok({ tastedOn: TODAY }), TODAY)).toBeNull();
    expect(validateDraft(ok({ tastedOn: "2026-12-13" }), TODAY)).toMatch(/今日まで/);
    expect(validateDraft(ok({ tastedOn: "" }), TODAY)).toMatch(/飲んだ日/);
  });

  it("ひとことは500文字まで", () => {
    expect(validateDraft(ok({ memo: "あ".repeat(MAX_MEMO_LENGTH) }), TODAY)).toBeNull();
    expect(validateDraft(ok({ memo: "あ".repeat(MAX_MEMO_LENGTH + 1) }), TODAY)).toMatch(/ひとこと/);
  });
});

describe("nameCandidates", () => {
  const drinks = [
    drink({ id: "1", kind: "sake", name: "山のしずく 純米吟醸" }),
    drink({ id: "2", kind: "wine", name: "丘の赤 2022" }),
    drink({ id: "3", kind: "beer", name: "丘のIPA" }),
    drink({ id: "4", kind: "wine", name: "南の畑 白" }),
  ];

  it("名前に入力した文字を含むお酒を、全種類から出す。選んでいる種類を上に", () => {
    expect(nameCandidates(drinks, "丘", "beer").map((d) => d.id)).toEqual(["3", "2"]);
    expect(nameCandidates(drinks, "丘", "wine").map((d) => d.id)).toEqual(["2", "3"]);
  });

  it("空白・全角半角・大文字小文字の違いは無視する", () => {
    expect(nameCandidates(drinks, "ｉｐａ", "beer").map((d) => d.id)).toEqual(["3"]);
    expect(nameCandidates(drinks, "山の しずく", "sake").map((d) => d.id)).toEqual(["1"]);
  });

  it("入力が空なら出さない。最大8本", () => {
    expect(nameCandidates(drinks, "", "sake")).toEqual([]);
    expect(nameCandidates(drinks, "  ", "sake")).toEqual([]);
    const many = Array.from({ length: 12 }, (_, i) => drink({ id: `m${i}`, name: `丘${i}` }));
    expect(nameCandidates(many, "丘", "sake")).toHaveLength(MAX_CANDIDATES);
  });
});

describe("findSameDrink", () => {
  const drinks = [drink({ id: "1", kind: "beer", name: "夜更けのIPA" }), drink({ id: "2", kind: "wine", name: "夜更けのIPA" })];
  it("同じ種類・同じ名前(空白・全角半角は無視)のお酒を見つける", () => {
    expect(findSameDrink(drinks, "beer", "夜更けの ＩＰＡ")?.id).toBe("1");
    expect(findSameDrink(drinks, "wine", "夜更けのIPA")?.id).toBe("2");
  });
  it("種類が違う・名前が違う・空なら見つからない", () => {
    expect(findSameDrink(drinks, "sake", "夜更けのIPA")).toBeNull();
    expect(findSameDrink(drinks, "beer", "夜更け")).toBeNull();
    expect(findSameDrink(drinks, "beer", "  ")).toBeNull();
  });
});

describe("validateDraftField(#515)", () => {
  it("足りない欄と理由を返す(欄の近くに出し、その欄へ移るため)", () => {
    expect(validateDraftField({ ...ok(), name: " " }, TODAY)).toEqual({ field: "name", message: "お酒の名前を入れてください" });
    expect(validateDraftField({ ...ok(), rating: null }, TODAY)?.field).toBe("rating");
    expect(validateDraftField({ ...ok(), body: null }, TODAY)?.field).toBe("body");
    expect(validateDraftField({ ...ok(), axis: null }, TODAY)?.field).toBe("axis");
    expect(validateDraftField(ok(), TODAY)).toBeNull();
  });
});

describe("記録を直す(#599)", () => {
  const drink: Drink = { id: "d1", kind: "wine", name: "丘の赤", wineColor: "red", origin: { country: "250", pref: null, region: "ボルドー" }, shared: true, createdBy: "me", createdAt: "2026-12-01T00:00:00Z" };
  const tasting: Tasting = { id: "t1", drinkId: "d1", createdBy: "me", tastedOn: "2026-12-05", rating: 2, body: 3, axis: 4, cups: 2, scene: "out", memo: null, photoPath: null, createdAt: "2026-12-05T10:00:00Z" };

  it("draftFromTasting は、記録とお酒の今の内容を入れる", () => {
    expect(draftFromTasting(drink, tasting)).toEqual({
      drinkId: "d1",
      kind: "wine",
      name: "丘の赤",
      wineColor: "red",
      origin: { country: "250", pref: null, region: "ボルドー" },
      shared: true,
      tastedOn: "2026-12-05",
      rating: 2,
      body: 3,
      axis: 4,
      cups: 2,
      scene: "out",
      memo: "",
    });
  });

  it("drinkFieldsChanged は、お酒の欄が変わったときだけ true", () => {
    const draft = draftFromTasting(drink, tasting);
    expect(drinkFieldsChanged(drink, draft)).toBe(false);
    expect(drinkFieldsChanged(drink, { ...draft, memo: "x", rating: 1 })).toBe(false);
    expect(drinkFieldsChanged(drink, { ...draft, name: "丘の赤 " })).toBe(false);
    expect(drinkFieldsChanged(drink, { ...draft, name: "丘のロゼ" })).toBe(true);
    expect(drinkFieldsChanged(drink, { ...draft, origin: { country: "380", pref: null, region: null } })).toBe(true);
  });

  it("validateEditDraftField は、お酒を直せる人だけ名前を確かめる", () => {
    const draft = { ...draftFromTasting(drink, tasting), name: "" };
    expect(validateEditDraftField(draft, "2026-12-19", true)?.field).toBe("name");
    expect(validateEditDraftField(draft, "2026-12-19", false)).toBeNull();
  });

  it("sameNameOther は、自分以外の同じ種類・同じ名前のお酒を返す", () => {
    const other: Drink = { ...drink, id: "d2", name: "丘の赤" };
    const draft = draftFromTasting(drink, tasting);
    expect(sameNameOther([drink], draft)).toBeNull();
    expect(sameNameOther([drink, other], draft)?.id).toBe("d2");
  });
});
