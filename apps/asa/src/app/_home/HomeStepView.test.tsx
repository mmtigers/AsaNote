import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeStepView } from "./HomeStepView";

afterEach(() => cleanup());

function setup(isTodaySelected: boolean, loaded = true) {
  render(
    <HomeStepView
      loaded={loaded}
      selectedOutcome={undefined}
      reasonTags={[]}
      isTodaySelected={isTodaySelected}
      onPointerDown={vi.fn()}
      onPointerUp={vi.fn()}
      onRecordClick={vi.fn()}
      onEditRecord={vi.fn()}
      onStartRecording={vi.fn()}
    />
  );
}

describe("HomeStepView のスワイプの手がかり(#557)", () => {
  it("今日を選んでいるときは、前の日へ移れることだけを出す", () => {
    setup(true);
    expect(screen.getByText("右へスワイプすると、前の日に移ります")).toBeTruthy();
    expect(screen.queryByText(/次の日/)).toBeNull();
  });

  it("前の日を選んでいるときは、前の日・次の日の両方を出す", () => {
    setup(false);
    expect(screen.getByText("右へスワイプで前の日・左へスワイプで次の日に移ります")).toBeTruthy();
  });

  it("補足文と同じ色のトークンを使う", () => {
    setup(true);
    expect(screen.getByText("右へスワイプすると、前の日に移ります").className).toContain("text-[var(--sub)]");
  });

  it("読み込み中は出さない", () => {
    setup(true, false);
    expect(screen.queryByText(/スワイプ/)).toBeNull();
  });
});
