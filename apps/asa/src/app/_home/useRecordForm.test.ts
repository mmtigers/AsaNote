import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalRecord } from "@/lib/db/localDb";
import type { Draft, Step } from "./types";

const { loadDraftMock, findLatestOwnRecordForDateMock, saveRecordMock, trackMock, showToastMock } = vi.hoisted(() => ({
  loadDraftMock: vi.fn(),
  findLatestOwnRecordForDateMock: vi.fn(),
  saveRecordMock: vi.fn(),
  trackMock: vi.fn(),
  showToastMock: vi.fn(),
}));

vi.mock("@note/core/platform/components/Toast", () => ({
  useToast: () => showToastMock,
}));

vi.mock("./draftStorage", () => ({
  loadDraft: loadDraftMock,
}));

vi.mock("@/lib/db/records", () => ({
  findLatestOwnRecordForDate: findLatestOwnRecordForDateMock,
  saveRecord: saveRecordMock,
}));

vi.mock("@/lib/db/queries", () => ({
  useOwnRecordsForReasons: () => [],
}));

vi.mock("@/lib/analytics", () => ({
  track: trackMock,
}));

const { useRecordForm } = await import("./useRecordForm");

function makeExisting(overrides: Partial<LocalRecord> = {}): LocalRecord {
  return {
    id: "existing-id",
    recordDate: "2025-09-14",
    outcome: null,
    wakeTime: null,
    wakeTags: [],
    triggerTags: [],
    reasonTags: [],
    responseTags: [],
    departTime: null,
    companion: null,
    handoff: null,
    memo: null,
    userId: "user-1",
    createdAt: "2025-09-14T00:00:00.000Z",
    updatedAt: "2025-09-14T00:00:00.000Z",
    syncStatus: "synced",
    ...overrides,
  };
}

function renderUseRecordForm(
  overrides: Partial<{
    date: string;
    today: string;
    userId: string | null;
    childId: string | null;
    cameFromEditLink: boolean;
    getIdleSeconds: () => number;
  }> = {}
) {
  const restoreStep = vi.fn();
  const goHome = vi.fn();
  const cameFromEditLink = { current: overrides.cameFromEditLink ?? false };

  const hook = renderHook(() =>
    useRecordForm({
      date: overrides.date ?? "2025-09-14",
      today: overrides.today ?? "2025-09-14",
      userId: overrides.userId ?? "user-1",
      childId: overrides.childId ?? null,
      cameFromEditLink,
      restoreStep,
      goHome,
      getIdleSeconds: overrides.getIdleSeconds,
    })
  );

  return { ...hook, restoreStep, goHome, cameFromEditLink };
}

beforeEach(() => {
  loadDraftMock.mockReturnValue(null);
  findLatestOwnRecordForDateMock.mockResolvedValue(undefined);
  saveRecordMock.mockResolvedValue(undefined);
  trackMock.mockClear();
  showToastMock.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useRecordForm", () => {
  it("下書きが同じ日付にあれば、それをフォームへ復元しステップも復元する", async () => {
    const draft: Draft = {
      date: "2025-09-14",
      step: "form" as Step,
      form: {
        id: "draft-id",
        outcome: "reluctant",
        reasonTags: ["注意された"],
        departTime: "07:50",
        memo: "メモ",
        wakeTime: "",
        wakeTags: [],
        triggerTags: [],
        responseTags: [],
        companion: "",
        handoff: "",
      },
    };
    loadDraftMock.mockReturnValue(draft);

    const { result, restoreStep } = renderUseRecordForm();

    await waitFor(() => expect(result.current.loaded).toBe(true));

    expect(result.current.form).toEqual(draft.form);
    expect(restoreStep).toHaveBeenCalledWith("form");
    expect(findLatestOwnRecordForDateMock).not.toHaveBeenCalled();
  });

  it("下書きが無ければDexieから当日の既存記録を読み込む", async () => {
    const existing = makeExisting({ outcome: "smooth", reasonTags: ["天気が良かった"], departTime: "07:40" });
    findLatestOwnRecordForDateMock.mockResolvedValue(existing);

    const { result } = renderUseRecordForm();

    await waitFor(() => expect(result.current.loaded).toBe(true));

    expect(result.current.form).toMatchObject({
      id: existing.id,
      outcome: "smooth",
      reasonTags: ["天気が良かった"],
      departTime: "07:40",
    });
  });

  it("下書きも既存記録も無ければ空のフォームになる", async () => {
    const { result } = renderUseRecordForm();

    await waitFor(() => expect(result.current.loaded).toBe(true));

    expect(result.current.form.outcome).toBeNull();
    expect(result.current.form.reasonTags).toEqual([]);
  });

  it("編集リンク経由でoutcome済みの記録があればformステップへ自動遷移する", async () => {
    const existing = makeExisting({ outcome: "reluctant", memo: "メモあり" });
    findLatestOwnRecordForDateMock.mockResolvedValue(existing);

    const { result, restoreStep } = renderUseRecordForm({ cameFromEditLink: true });

    await waitFor(() => expect(result.current.loaded).toBe(true));

    expect(restoreStep).toHaveBeenCalledWith("form");
  });

  it("編集リンク経由でoutcome未設定の記録でもformステップへ自動遷移する", async () => {
    const existing = makeExisting({ outcome: null });
    findLatestOwnRecordForDateMock.mockResolvedValue(existing);

    const { result, restoreStep } = renderUseRecordForm({ cameFromEditLink: true });

    await waitFor(() => expect(result.current.loaded).toBe(true));

    expect(restoreStep).toHaveBeenCalledWith("form");
  });

  it("selectOutcomeは同じカテゴリ内の切り替えならreasonTagsを維持する", async () => {
    const existing = makeExisting({ outcome: "reluctant", reasonTags: ["注意された"] });
    findLatestOwnRecordForDateMock.mockResolvedValue(existing);

    const { result } = renderUseRecordForm();
    await waitFor(() => expect(result.current.loaded).toBe(true));

    act(() => {
      result.current.selectOutcome("absent");
    });

    expect(result.current.form.reasonTags).toEqual(["注意された"]);
  });

  it("selectOutcomeはsmooth⇔非smoothの切り替えでreasonTagsをリセットする", async () => {
    const existing = makeExisting({ outcome: "smooth", reasonTags: ["天気が良かった"] });
    findLatestOwnRecordForDateMock.mockResolvedValue(existing);

    const { result } = renderUseRecordForm();
    await waitFor(() => expect(result.current.loaded).toBe(true));

    act(() => {
      result.current.selectOutcome("reluctant");
    });

    expect(result.current.form.reasonTags).toEqual([]);
  });

  it("handleSaveはsaveRecordを呼び、共通のトーストで「保存しました」を知らせ、goHomeを呼ぶ(#524)", async () => {
    const { result, goHome } = renderUseRecordForm();
    await waitFor(() => expect(result.current.loaded).toBe(true));

    await act(async () => {
      await result.current.handleSave();
    });

    expect(saveRecordMock).toHaveBeenCalledTimes(1);
    expect(showToastMock).toHaveBeenCalledWith("💐 保存しました");
    expect(goHome).toHaveBeenCalledTimes(1);
  });

  it("saveRecordが失敗したら、エラーを出し、toast・goHomeをせずフォームを保持する(#132)", async () => {
    saveRecordMock.mockRejectedValueOnce(new Error("QuotaExceededError"));
    const { result, goHome } = renderUseRecordForm();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    act(() => {
      result.current.setForm((f) => ({ ...f, memo: "入力中のメモ" }));
    });

    await act(async () => {
      await result.current.handleSave();
    });

    expect(result.current.saveError).not.toBeNull();
    expect(showToastMock).not.toHaveBeenCalled();
    expect(goHome).not.toHaveBeenCalled();
    expect(trackMock).not.toHaveBeenCalledWith("record_saved", expect.anything(), expect.anything());
    expect(result.current.form.memo).toBe("入力中のメモ");

    await act(async () => {
      await result.current.handleSave();
    });

    expect(result.current.saveError).toBeNull();
    expect(goHome).toHaveBeenCalledTimes(1);
  });

  it("日付を切り替えた後は、前の日付のis_edit判定を引きずらない(#バグ修正)", async () => {
    const existingOnDateA = makeExisting({ outcome: "smooth" });
    findLatestOwnRecordForDateMock.mockResolvedValueOnce(existingOnDateA);

      const restoreStep = vi.fn();
    const goHome = vi.fn();
    const cameFromEditLink = { current: false };

    const { result, rerender } = renderHook(
      ({ date }: { date: string }) =>
        useRecordForm({
          date,
          today: "2025-09-14",
          userId: "user-1",
          childId: null,
          cameFromEditLink,
              restoreStep,
          goHome,
        }),
      { initialProps: { date: "2025-09-14" } }
    );

    // 日付A: 既存記録(outcome入り)を読み込む → is_editが確定する
    await waitFor(() => expect(result.current.loaded).toBe(true));

    // 日付Bへ切り替え。日付Bは下書きのみが存在するケース(is_edit不明のまま)。
    const draftOnDateB: Draft = {
      date: "2025-09-15",
      step: "form" as Step,
      form: {
        id: "draft-b-id",
        outcome: "reluctant",
        reasonTags: [],
        departTime: "",
        memo: "",
        wakeTime: "",
        wakeTags: [],
        triggerTags: [],
        responseTags: [],
        companion: "",
        handoff: "",
      },
    };
    loadDraftMock.mockReturnValue(draftOnDateB);
    rerender({ date: "2025-09-15" });

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.form.id).toBe("draft-b-id"); // 日付Bは下書きから復元されている

    await act(async () => {
      await result.current.handleSave();
    });

    const savedCall = trackMock.mock.calls.find(([eventName]) => eventName === "record_saved");
    expect(savedCall).toBeDefined();
    // 日付Aの既存記録(outcome入り)由来のis_edit=trueが、日付Bの保存にまで
    // 引き継がれてはいけない(日付Bでは不明なのでis_editキー自体が無いのが正しい)。
    expect(savedCall![1]).not.toHaveProperty("is_edit");
  });

  it("getIdleSecondsを渡すと、record_savedにidle_secondsを付ける(渡さなければ付けない)", async () => {
    const withIdle = renderUseRecordForm({ getIdleSeconds: () => 240 });
    await waitFor(() => expect(withIdle.result.current.loaded).toBe(true));
    await act(async () => {
      await withIdle.result.current.handleSave();
    });
    const saved = trackMock.mock.calls.find(([eventName]) => eventName === "record_saved");
    expect(saved![1]).toMatchObject({ idle_seconds: 240 });

    trackMock.mockClear();
    const withoutIdle = renderUseRecordForm();
    await waitFor(() => expect(withoutIdle.result.current.loaded).toBe(true));
    await act(async () => {
      await withoutIdle.result.current.handleSave();
    });
    const saved2 = trackMock.mock.calls.find(([eventName]) => eventName === "record_saved");
    expect(saved2![1]).not.toHaveProperty("idle_seconds");
  });
});
