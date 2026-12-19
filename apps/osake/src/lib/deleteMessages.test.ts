import { describe, expect, it } from "vitest";
import { removeDrinkMessage, removeTastingMessage } from "./deleteMessages";

describe("消す前の確認文(#516)", () => {
  it("記録: 日付と、写真があれば写真も消えることを書く", () => {
    expect(removeTastingMessage({ tastedOn: "2026-12-03", photoPath: "a.jpg" })).toBe("2026/12/03 の記録を消します。写真も消えます。元に戻せません。");
    expect(removeTastingMessage({ tastedOn: "2026-12-03", photoPath: null })).toBe("2026/12/03 の記録を消します。元に戻せません。");
  });

  it("お酒: 自分と家族の記録の件数・写真を書く", () => {
    const ts = [
      { tastedOn: "2026-12-01", photoPath: "a.jpg", createdBy: "me" },
      { tastedOn: "2026-12-02", photoPath: null, createdBy: "me" },
      { tastedOn: "2026-12-03", photoPath: null, createdBy: "fam" },
    ];
    expect(removeDrinkMessage("獺祭", ts, "me")).toBe("「獺祭」と、あなたの記録2件・家族の記録1件・写真を消します。元に戻せません。");
    expect(removeDrinkMessage("獺祭", ts.slice(1, 2), "me")).toBe("「獺祭」と、あなたの記録1件を消します。元に戻せません。");
  });
});
