// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// ホームの上の方のお知らせ類は、この試験では関係しないので空にする。
vi.mock("@/components/LoginStatus", () => ({ LoginStatus: () => null }));
vi.mock("@/components/ReleaseNotice", () => ({ ReleaseNotice: () => null }));
vi.mock("@/components/PartnerRecordStatus", () => ({ PartnerRecordStatus: () => null }));
vi.mock("@/components/RecordReminderNotice", () => ({ RecordReminderNotice: () => null }));
vi.mock("@/components/LiaisonMemoNotice", () => ({ LiaisonMemoNotice: () => null }));
vi.mock("@/components/MonthCalendar", () => ({ MonthCalendar: () => null }));
vi.mock("@/lib/db/photos", () => ({ useRecordPhotos: () => [] }));

import { HomeStepView } from "./HomeStepView";

afterEach(cleanup);

function renderHome(openError: string | null) {
  return render(
    <HomeStepView
      today="2026-12-19"
      selectedDate="2026-12-19"
      onSelectDate={() => {}}
      viewMonth={{ year: 2026, month: 12 }}
      onMonthChange={() => {}}
      statusByDate={new Map()}
      childList={[]}
      childId={null}
      onSelectChild={() => {}}
      ownRecord={null}
      onStart={() => {}}
      openError={openError}
    />
  );
}

describe("記録を開けなかったときの表示(#568)", () => {
  it("記録ボタンのすぐ上に、画面の中の文として出す", () => {
    renderHome("記録を開けませんでした。時間をおいて、もう一度お試しください。");
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("記録を開けませんでした。時間をおいて、もう一度お試しください。");
    const button = screen.getByRole("button", { name: /今夜の様子を記録する/ });
    expect(alert.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("失敗していなければ出さない", () => {
    renderHome(null);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
