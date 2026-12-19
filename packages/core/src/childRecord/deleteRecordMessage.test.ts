import { describe, expect, it } from "vitest";
import { deleteRecordMessage } from "./deleteRecordMessage";

describe("deleteRecordMessage(#516・#517)", () => {
  it("日付と子どもの名前、写真が消えることを書き、「元に戻せません」とは書かない", () => {
    const text = deleteRecordMessage({ recordDate: "2026-12-18", childName: "ともや", withPhotos: true });
    expect(text).toBe("12月18日(金)のともやの記録を削除します。写真も一緒に消えます。消したすぐあとなら「元に戻す」で戻せます。");
    expect(text).not.toContain("元に戻せません");
  });

  it("子どもが分からないときは日付だけ", () => {
    expect(deleteRecordMessage({ recordDate: "2026-12-18" })).toBe("12月18日(金)の記録を削除します。消したすぐあとなら「元に戻す」で戻せます。");
  });
});
