import { afterEach, describe, expect, it } from "vitest";
import { APP_ID } from "./appConfig";
import { BUILTINS } from "./builtins";
import { markVersionSeen } from "./releaseSeen";

// 公開後は、ユーザーの端末にこれらのキー・イベント名で値が保存される。
// 変えると保存済みの値が読めなくなるため、名前を固定する(あさノート・よるノートと同じ方式)。
afterEach(() => window.localStorage.clear());

describe("localStorage のキーとイベント名(変更禁止)", () => {
  it("APP_ID", () => {
    expect(APP_ID).toBe("gohan-note");
  });

  it("最後に見たリリース: キーとイベント名", () => {
    let notified = 0;
    const onChange = () => notified++;
    window.addEventListener("gohan-note:release-seen-changed", onChange);
    markVersionSeen("1.2.3");
    window.removeEventListener("gohan-note:release-seen-changed", onChange);

    expect(window.localStorage.getItem("gohan-note:lastSeenReleaseVersion")).toBe("1.2.3");
    expect(notified).toBe(1);
  });
});

describe("はじめの20品の key(DB の builtin_key に入るので変更禁止)", () => {
  it("並びと key", () => {
    expect(BUILTINS.map((b) => b.key)).toEqual([
      "nikujaga", "tamagoyaki", "hotcake", "curry", "hamburg", "karaage", "shogayaki", "gyoza", "yakizakana", "mabo",
      "omurice", "chahan", "takikomi", "meatsauce", "udon", "misoshiru", "tonjiru", "potesala", "kinpira", "ohitashi",
    ]);
  });
});
