import { afterEach, describe, expect, it } from "vitest";
import { APP_ID } from "./appConfig";
import { PRESETS } from "./presets";
import { markVersionSeen } from "./releaseSeen";

// 公開後は、ユーザーの端末にこれらのキー・イベント名で値が保存される。
// 変えると保存済みの値が読めなくなるため、名前を固定する(あさノート・よるノートと同じ方式)。
afterEach(() => window.localStorage.clear());

describe("localStorage のキーとイベント名(変更禁止)", () => {
  it("APP_ID", () => {
    expect(APP_ID).toBe("ie-note");
  });

  it("最後に見たリリース: キーとイベント名", () => {
    let notified = 0;
    const onChange = () => notified++;
    window.addEventListener("ie-note:release-seen-changed", onChange);
    markVersionSeen("1.2.3");
    window.removeEventListener("ie-note:release-seen-changed", onChange);

    expect(window.localStorage.getItem("ie-note:lastSeenReleaseVersion")).toBe("1.2.3");
    expect(notified).toBe(1);
  });
});

describe("最初から入れる5項目(docs/SPEC.md §5)", () => {
  it("名前と月", () => {
    expect(PRESETS.map((p) => [p.title, p.month])).toEqual([
      ["大掃除", 12],
      ["年賀状", 12],
      ["お花見", 4],
      ["衣替え(春)", 4],
      ["衣替え(秋)", 10],
    ]);
  });
  it("どれもチェックを持ち、文言は60文字以内", () => {
    for (const p of PRESETS) {
      expect(p.checks.length).toBeGreaterThan(0);
      for (const c of p.checks) expect(c.length).toBeLessThanOrEqual(60);
    }
  });
});
