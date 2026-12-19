import { describe, expect, it } from "vitest";
import { buildRecordPreview, type PreviewInput } from "./recordPreview";

const EMPTY: PreviewInput = {
  outcome: null,
  times: {},
  dinner: null,
  dinnerWhy: [],
  free: [],
  friend: [],
  trigger: [],
  behavior: [],
  response: [],
  responseEffect: null,
  body: [],
  memo: null,
  photoCount: 0,
};

describe("buildRecordPreview", () => {
  it("結果が未選択ならnull", () => {
    expect(buildRecordPreview(EMPTY)).toBeNull();
  });

  it("結果だけなら一文", () => {
    expect(buildRecordPreview({ ...EMPTY, outcome: "calm" })).toBe("穏やかな夜。");
  });

  it("入力した項目だけを文章にする", () => {
    const text = buildRecordPreview({
      ...EMPTY,
      outcome: "rough",
      times: { arrive: "late", hwStart: "early", bed: "mid" },
      dinner: "little",
      dinnerWhy: ["においが苦手"],
      free: ["TV", "読書"],
      trigger: ["時間切れ・間に合わない"],
      behavior: ["号泣"],
      response: ["放置"],
      responseEffect: "mid",
      body: ["疲れ"],
      photoCount: 2,
      memo: "友達を家に呼べた。",
    });
    expect(text).toBe(
      "少し荒れた夜。15時以降に帰宅。宿題は15〜17時に開始。夕食は少し(においが苦手)。" +
        "自由時間は「TV・読書」。きっかけは「時間切れ・間に合わない」。号泣があった。" +
        "対応は「放置」(少し効いた)。からだ: 疲れ。写真2枚。20〜21時に消灯。友達を家に呼べた。"
    );
  });

  it("穏やかな日は、荒れの項目が残っていても文章にしない", () => {
    const text = buildRecordPreview({ ...EMPTY, outcome: "calm", trigger: ["宿題"], behavior: ["号泣"], response: ["放置"] });
    expect(text).toBe("穏やかな夜。");
  });

  it("夕食の時刻・お風呂・友達も1日の流れの順で文章にする(#562)", () => {
    const text = buildRecordPreview({
      ...EMPTY,
      outcome: "calm",
      times: { arrive: "mid", dinner: "18:00", bath: "mid", bed: "late" },
      dinner: "ate",
      free: ["外遊び"],
      friend: ["約束あり"],
    });
    expect(text).toBe(
      "穏やかな夜。14〜15時に帰宅。夕食は18時ごろ、食べた。お風呂は17〜19時。" +
        "自由時間は「外遊び」。友達: 約束あり。21時以降に消灯。"
    );
  });

  it("夕食は時刻だけでも文章にし、ちょうどでない時刻は分まで出す。お風呂の「ほか」の時刻は「ごろ」", () => {
    expect(buildRecordPreview({ ...EMPTY, outcome: "calm", times: { dinner: "17:30", bath: "20:30" } })).toBe(
      "穏やかな夜。夕食は17:30ごろ。お風呂は20:30ごろ。"
    );
  });

  it("友達のタグが複数なら「・」でつなぐ", () => {
    expect(buildRecordPreview({ ...EMPTY, outcome: "calm", friend: ["約束あり", "公園"] })).toBe(
      "穏やかな夜。友達: 約束あり・公園。"
    );
  });

  it("「ほか」で選んだ時刻は「ごろ」を付けて文章にする", () => {
    expect(buildRecordPreview({ ...EMPTY, outcome: "calm", times: { arrive: "14:45", bed: "21:30" } })).toBe(
      "穏やかな夜。14:45ごろに帰宅。21:30ごろに消灯。"
    );
  });
});
