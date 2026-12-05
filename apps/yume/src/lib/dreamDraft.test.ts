import { afterEach, describe, expect, it } from "vitest";
import { UNDECIDED } from "./dreams";
import { NEW_DREAM_DRAFT, clearAllDreamDrafts, clearDreamDraft, loadDreamDraft, saveDreamDraft, type DreamDraft } from "./dreamDraft";

const draft: DreamDraft = {
  form: { title: "ハワイ", memo: "", label: "family", when: UNDECIDED, color: null, emoji: null },
  newId: "n1",
  savedAt: "2026-12-05T00:00:00Z",
};

afterEach(() => window.localStorage.clear());

describe("入力途中の下書き", () => {
  it("利用者・ゆめごとに残す", () => {
    saveDreamDraft("u1", NEW_DREAM_DRAFT, draft);
    expect(loadDreamDraft("u1", NEW_DREAM_DRAFT)).toEqual(draft);
    expect(loadDreamDraft("u2", NEW_DREAM_DRAFT)).toBeNull();
    expect(loadDreamDraft("u1", "d1")).toBeNull();
  });

  it("消せる", () => {
    saveDreamDraft("u1", "d1", draft);
    clearDreamDraft("u1", "d1");
    expect(loadDreamDraft("u1", "d1")).toBeNull();
  });

  it("壊れた値は無視する", () => {
    window.localStorage.setItem("yume-note:draft:u1:new", "{");
    expect(loadDreamDraft("u1", NEW_DREAM_DRAFT)).toBeNull();
    window.localStorage.setItem("yume-note:draft:u1:new", JSON.stringify({ form: { title: 1 } }));
    expect(loadDreamDraft("u1", NEW_DREAM_DRAFT)).toBeNull();
  });

  it("ログアウト・退会では、誰の下書きも全部消す(ほかの値は残す)", () => {
    saveDreamDraft("u1", NEW_DREAM_DRAFT, draft);
    saveDreamDraft("u2", "d1", draft);
    window.localStorage.setItem("yume-note:lastSeenReleaseVersion", "0.3.0");
    clearAllDreamDrafts();
    expect(loadDreamDraft("u1", NEW_DREAM_DRAFT)).toBeNull();
    expect(loadDreamDraft("u2", "d1")).toBeNull();
    expect(window.localStorage.getItem("yume-note:lastSeenReleaseVersion")).toBe("0.3.0");
  });
});
