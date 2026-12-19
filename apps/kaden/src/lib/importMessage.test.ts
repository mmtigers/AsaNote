import { describe, expect, it } from "vitest";
import { importMessage } from "./importMessage";
import { addEvent, addPhoto, startState } from "./state";

// 設定 › データの「読み込む」の確認には、置き換わる件数と、写真が引き継がれないことを書く(#589)。
describe("importMessage", () => {
  it("いまの家電・できごと・写真の件数と、貼り付けた記録の家電・できごとの件数を並べる", () => {
    let now = startState({ surname: "山田", family: 4, picks: [{ key: "fridge", year: 2018 }, { key: "tv", year: 2020 }] });
    const r = addEvent(now, { emp: now.emps[0]!.id, kind: "care", date: "2026-12-01", memo: null, amount: null, shop: null, careKey: null, warrantyUntil: null });
    now = addPhoto(r.state, { id: "p1", event: r.event.id, path: "u/e/p1.jpg" });
    const next = startState({ surname: "山田", family: 4, picks: [{ key: "rice", year: 2015 }] });
    const text = importMessage(now, next);
    expect(text).toContain("いまの記録（家電2台・できごと1件・写真1枚）");
    expect(text).toContain("貼り付けた記録（家電1台・できごと0件）");
    expect(text).toContain("写真は引き継がれません");
    expect(text).toContain("元に戻せません");
  });
});
