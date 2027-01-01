// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// ホームの上の方のお知らせ類は、この試験では関係しないので空にする。
vi.mock("@/components/LoginStatus", () => ({ LoginStatus: () => null }));
vi.mock("@/components/ReleaseNotice", () => ({ ReleaseNotice: () => null }));
vi.mock("@/components/PartnerRecordStatus", () => ({ PartnerRecordStatus: () => null }));
vi.mock("@/components/RecordReminderNotice", () => ({ RecordReminderNotice: () => null }));
vi.mock("@/components/LiaisonMemoNotice", () => ({ LiaisonMemoNotice: () => null }));

import { HomeStepView } from "./HomeStepView";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const onOpenDate = vi.fn();
const onMonthChange = vi.fn();

function renderHome(openError: string | null, month = 12) {
  return render(
    <HomeStepView
      today="2026-12-19"
      selectedDate="2026-12-19"
      onOpenDate={onOpenDate}
      viewMonth={{ year: 2026, month }}
      onMonthChange={onMonthChange}
      statusByDate={new Map()}
      childList={[]}
      childId={null}
      onSelectChild={() => {}}
      openError={openError}
    />
  );
}

describe("記録を開けなかったときの表示(#568)", () => {
  it("カレンダーのすぐ下に、画面の中の文として出す", () => {
    renderHome("記録を開けませんでした。時間をおいて、もう一度お試しください。");
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("記録を開けませんでした。時間をおいて、もう一度お試しください。");
    const hint = screen.getByText("日付をタップすると、記録できます");
    expect(alert.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("失敗していなければ出さない", () => {
    renderHome(null);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("カレンダーの操作", () => {
  it("日付をタップすると、その日の記録を開く", () => {
    renderHome(null);
    fireEvent.click(screen.getByRole("button", { name: /^15日/ }));
    expect(onOpenDate).toHaveBeenCalledWith("2026-12-15");
  });

  it("別の月の「今日」は、今月の表示へ戻すだけで、記録は開かない", () => {
    renderHome(null, 11);
    fireEvent.click(screen.getByRole("button", { name: "今日" }));
    expect(onMonthChange).toHaveBeenCalledWith(2026, 12);
    expect(onOpenDate).not.toHaveBeenCalled();
  });
});
