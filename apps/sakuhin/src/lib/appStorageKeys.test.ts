import { afterEach, describe, expect, it } from "vitest";
import { APP_ID } from "./appConfig";
import { markVersionSeen } from "./releaseSeen";
import { setSelectedChildId } from "./selectedChild";

// 公開後は、ユーザーの端末にこれらのキー・イベント名で値が保存される。
// 変えると保存済みの値が読めなくなるため、名前を固定する(あさノート・よるノートと同じ方式)。
afterEach(() => window.localStorage.clear());

describe("localStorage のキーとイベント名(変更禁止)", () => {
  it("APP_ID", () => {
    expect(APP_ID).toBe("sakuhin-note");
  });

  it("最後に見たリリース: キーとイベント名", () => {
    let notified = 0;
    const onChange = () => notified++;
    window.addEventListener("sakuhin-note:release-seen-changed", onChange);
    markVersionSeen("1.2.3");
    window.removeEventListener("sakuhin-note:release-seen-changed", onChange);

    expect(window.localStorage.getItem("sakuhin-note:lastSeenReleaseVersion")).toBe("1.2.3");
    expect(notified).toBe(1);
  });

  it("最後に開いた子どもの館: キー", () => {
    setSelectedChildId("c1");
    expect(window.localStorage.getItem("sakuhin-note:selectedChildId")).toBe("c1");
  });
});
