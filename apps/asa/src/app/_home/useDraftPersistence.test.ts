import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { saveDraftMock, clearDraftMock, toastMock } = vi.hoisted(() => ({ saveDraftMock: vi.fn(), clearDraftMock: vi.fn(), toastMock: vi.fn() }));
vi.mock("./draftStorage", () => ({ saveDraft: saveDraftMock, clearDraft: clearDraftMock }));
vi.mock("@note/core/platform/components/Toast", () => ({ useToast: () => toastMock }));

import { useDraftPersistence } from "./useDraftPersistence";
import { emptyForm, type Step } from "./types";

const form = emptyForm();

function setup(dirty: boolean, justSaved = false) {
  const justSavedRef = { current: justSaved };
  return renderHook(({ step }: { step: Step }) => useDraftPersistence({ loaded: true, date: "2026-12-18", step, form, childId: "c1", justSavedRef, isDirty: () => dirty }), {
    initialProps: { step: "form" as Step },
  });
}

beforeEach(() => vi.clearAllMocks());

describe("useDraftPersistence(#514)", () => {
  it("フォームの間は下書きを残し続ける", () => {
    setup(false);
    expect(saveDraftMock).toHaveBeenCalledWith({ date: "2026-12-18", step: "form", form, childId: "c1" });
  });

  it("入力を変えたまま戻ったら、下書きを残して知らせる(消さない)", () => {
    const { rerender } = setup(true);
    rerender({ step: "home" });
    expect(clearDraftMock).not.toHaveBeenCalled();
    expect(saveDraftMock).toHaveBeenLastCalledWith({ date: "2026-12-18", step: "home", form, childId: "c1" });
    expect(toastMock).toHaveBeenCalledWith("入力途中の内容を下書きに残しました");
  });

  it("何も変えずに戻ったとき・保存したあとは、下書きを消す", () => {
    const a = setup(false);
    a.rerender({ step: "home" });
    expect(clearDraftMock).toHaveBeenCalledTimes(1);
    a.unmount();
    const b = setup(true, true);
    b.rerender({ step: "home" });
    expect(clearDraftMock).toHaveBeenCalledTimes(2);
  });

  it("ホームを開いただけでは、残した下書きに触れない", () => {
    renderHook(() =>
      useDraftPersistence({ loaded: true, date: "2026-12-18", step: "home", form, childId: null, justSavedRef: { current: false }, isDirty: () => false })
    );
    expect(clearDraftMock).not.toHaveBeenCalled();
    expect(saveDraftMock).not.toHaveBeenCalled();
  });
});
