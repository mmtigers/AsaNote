import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { saveDraftMock, clearDraftMock, loadDraftMock, toastMock } = vi.hoisted(() => ({
  saveDraftMock: vi.fn(),
  clearDraftMock: vi.fn(),
  loadDraftMock: vi.fn(),
  toastMock: vi.fn(),
}));
vi.mock("./draftStorage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./draftStorage")>()),
  saveDraft: saveDraftMock,
  clearDraft: clearDraftMock,
  loadDraft: loadDraftMock,
}));
vi.mock("@note/core/platform/components/Toast", () => ({ useToast: () => toastMock }));

import { useDraftPersistence } from "./useDraftPersistence";
import { emptyForm, type Draft, type Step } from "./types";

const form = emptyForm();

function setup(dirty: boolean, justSaved = false) {
  const justSavedRef = { current: justSaved };
  return renderHook(({ step }: { step: Step }) => useDraftPersistence({ loaded: true, date: "2026-12-18", step, form, childId: "c1", justSavedRef, isDirty: () => dirty }), {
    initialProps: { step: "form" as Step },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  loadDraftMock.mockReturnValue(null);
});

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

  describe("別の日・別の子の入力途中を黙って上書き・削除しない(#552)", () => {
    const othersDraft: Draft = { date: "2026-12-18", step: "form", form: { ...emptyForm(), memo: "Aさんの入力途中" }, childId: "child-a" };

    function setupWith(stored: Draft | null, dirty: boolean, justSaved = false) {
      loadDraftMock.mockReturnValue(stored);
      const justSavedRef = { current: justSaved };
      return renderHook(
        ({ step }: { step: Step }) =>
          useDraftPersistence({ loaded: true, date: "2026-12-18", step, form, childId: "child-b", multipleChildren: true, justSavedRef, isDirty: () => dirty }),
        { initialProps: { step: "form" as Step } }
      );
    }

    it("別の子の入力途中が残っている間は、記録の画面の内容で上書きしない", () => {
      setupWith(othersDraft, false);
      expect(saveDraftMock).not.toHaveBeenCalled();
    });

    it("保存して戻っても、別の子の入力途中は消さない", () => {
      const { rerender } = setupWith(othersDraft, true, true);
      rerender({ step: "home" });
      expect(clearDraftMock).not.toHaveBeenCalled();
    });

    it("入力を変えたまま戻っても、別の子の入力途中を上書きせず、そのことを知らせる", () => {
      const { rerender } = setupWith(othersDraft, true);
      rerender({ step: "home" });
      expect(saveDraftMock).not.toHaveBeenCalled();
      expect(clearDraftMock).not.toHaveBeenCalled();
      expect(toastMock).toHaveBeenCalledWith("ほかの入力途中があるため、この入力は下書きに残していません");
    });

    it("「もどる」で残した同じ記録の下書きも、開き直しただけでは上書きしない", () => {
      setupWith({ ...othersDraft, step: "home", childId: "child-b" }, false);
      expect(saveDraftMock).not.toHaveBeenCalled();
    });

    it("この記録の下書きなら、これまでどおり残し続ける", () => {
      setupWith({ ...othersDraft, childId: "child-b" }, false);
      expect(saveDraftMock).toHaveBeenCalledWith({ date: "2026-12-18", step: "form", form, childId: "child-b" });
    });

    it("日付・子どもを切り替えた直後は、前の記録の内容を新しい日付・子どもの下書きとして書かない", () => {
      loadDraftMock.mockReturnValue(null);
      const { rerender } = renderHook(
        ({ childId }: { childId: string }) =>
          useDraftPersistence({ loaded: true, date: "2026-12-18", step: "form", form, childId, multipleChildren: true, justSavedRef: { current: false }, isDirty: () => false }),
        { initialProps: { childId: "child-b" } }
      );
      saveDraftMock.mockClear();
      rerender({ childId: "child-a" });
      expect(saveDraftMock).not.toHaveBeenCalled();
    });
  });
});
