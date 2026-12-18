import { describe, expect, it } from "vitest";
import { EMOJI_CATEGORIES, EMOJI_LIST, SUGGESTION_COUNT, categoryOfEmoji, firstGrapheme, suggestEmojis } from "./emoji";

describe("suggestEmojis", () => {
  it("書いた言葉に合う絵を先に出す(例: ディズニー→🏰、旅行→✈️、温泉→♨️)", () => {
    expect(suggestEmojis("ディズニーランドに行く")[0]).toBe("🏰");
    expect(suggestEmojis("家族旅行")[0]).toBe("✈️");
    expect(suggestEmojis("祖父母と温泉旅行")).toEqual(expect.arrayContaining(["♨️", "✈️"]));
  });

  it("いつも5つ出す。合うものが無ければ、どれにでも合う絵", () => {
    expect(suggestEmojis("")).toEqual(["✨", "🎈", "🌈", "⭐", "❤️"]);
    expect(suggestEmojis("ディズニー")).toHaveLength(SUGGESTION_COUNT);
    expect(new Set(suggestEmojis("ディズニー")).size).toBe(SUGGESTION_COUNT);
  });

  it("ほかの絵の一覧は約50個で、重複が無い", () => {
    expect(EMOJI_LIST.length).toBeGreaterThanOrEqual(45);
    expect(new Set(EMOJI_LIST).size).toBe(EMOJI_LIST.length);
  });
});

describe("EMOJI_CATEGORIES", () => {
  it("旅行・食べ物・飲み物・アミューズメントの種類がある", () => {
    const names = EMOJI_CATEGORIES.map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(["旅行", "食べ物", "飲み物", "アミューズメント"]));
    for (const c of EMOJI_CATEGORIES) expect(c.emojis.length).toBeGreaterThan(0);
  });

  it("絵から種類を引ける。どこにも無い絵と、未選択の絵は、それぞれ「その他」と先頭の種類", () => {
    expect(categoryOfEmoji("🍷").name).toBe("飲み物");
    expect(categoryOfEmoji("🏰").name).toBe("アミューズメント");
    expect(categoryOfEmoji("🦄").name).toBe("その他");
    expect(categoryOfEmoji(null).name).toBe("旅行");
  });
});

describe("firstGrapheme", () => {
  it("最初の1文字(結合した絵文字は全体)", () => {
    expect(firstGrapheme(" 🏰🎢 ")).toBe("🏰");
    expect(firstGrapheme("🇪🇸")).toBe("🇪🇸");
    expect(firstGrapheme("👨‍👩‍👧")).toBe("👨‍👩‍👧");
    expect(firstGrapheme("あいう")).toBe("あ");
    expect(firstGrapheme("  ")).toBeNull();
  });
});
