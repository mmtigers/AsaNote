import { afterEach, describe, expect, it } from "vitest";
import { APP_ID } from "./appConfig";
import { saveCommentDraft, saveDreamDraft, saveFulfillDraft } from "./dreamDraft";
import { UNDECIDED } from "./dreams";
import { markVersionSeen } from "./releaseSeen";

// 公開後は、ユーザーの端末にこれらのキー・イベント名で値が保存される。
// 変えると保存済みの値が読めなくなるため、名前を固定する(あさノート・よるノートと同じ方式)。
afterEach(() => window.localStorage.clear());

describe("localStorage のキーとイベント名(変更禁止)", () => {
  it("APP_ID", () => {
    expect(APP_ID).toBe("yume-note");
  });

  it("最後に見たリリース: キーとイベント名", () => {
    let notified = 0;
    const onChange = () => notified++;
    window.addEventListener("yume-note:release-seen-changed", onChange);
    markVersionSeen("1.2.3");
    window.removeEventListener("yume-note:release-seen-changed", onChange);

    expect(window.localStorage.getItem("yume-note:lastSeenReleaseVersion")).toBe("1.2.3");
    expect(notified).toBe(1);
  });

  it("入力途中の下書き: 利用者・ゆめごとのキー(足す画面は new)", () => {
    const form = { title: "ハワイ", memo: "", label: "family" as const, when: UNDECIDED, color: null, emoji: null };
    saveDreamDraft("u1", "new", { form, savedAt: "2026-12-05T00:00:00Z" });
    saveDreamDraft("u1", "d1", { form, savedAt: "2026-12-05T00:00:00Z" });
    expect(window.localStorage.getItem("yume-note:draft:u1:new")).not.toBeNull();
    expect(window.localStorage.getItem("yume-note:draft:u1:d1")).not.toBeNull();
  });

  it("叶った画面の下書き: 利用者・ゆめごとのキー", () => {
    saveFulfillDraft("u1", "d1", { on: "2026-12-07", note: "", savedAt: "2026-12-07T00:00:00Z" });
    expect(window.localStorage.getItem("yume-note:draft:u1:fulfill:d1")).not.toBeNull();
  });

  it("コメントの書きかけ: 利用者・ゆめごとのキー。空なら残さない", () => {
    saveCommentDraft("u1", "d1", "書きかけ");
    expect(window.localStorage.getItem("yume-note:draft:u1:comment:d1")).toBe("書きかけ");
    saveCommentDraft("u1", "d1", "");
    expect(window.localStorage.getItem("yume-note:draft:u1:comment:d1")).toBeNull();
  });
});
