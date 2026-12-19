import { afterEach, describe, expect, it, vi } from "vitest";
import { clearFormDraft, formatDraftTime, loadFormDraft, saveFormDraft } from "./formDraft";

const isNote = (v: unknown): v is { text: string } => typeof v === "object" && v !== null && typeof (v as { text?: unknown }).text === "string";

afterEach(() => window.localStorage.clear());

describe("フォームの下書き(#514)", () => {
  it("残して読み、消せる", () => {
    saveFormDraft("k", { text: "書きかけ" });
    expect(loadFormDraft("k", isNote)?.value).toEqual({ text: "書きかけ" });
    clearFormDraft("k");
    expect(loadFormDraft("k", isNote)).toBeNull();
  });

  it("形の違う値・壊れた値は読まない", () => {
    window.localStorage.setItem("k", JSON.stringify({ value: { text: 1 }, savedAt: "x" }));
    expect(loadFormDraft("k", isNote)).toBeNull();
    window.localStorage.setItem("k", "{");
    expect(loadFormDraft("k", isNote)).toBeNull();
  });

  it("時刻を短く出す", () => {
    expect(formatDraftTime(new Date(2026, 11, 18, 21, 5).toISOString())).toBe("12/18 21:05");
  });
});

describe("useFormDraft(#514)", () => {
  it("入力が変わっている間は残し、次に開いたときに戻す。clear で消す", async () => {
    const { renderHook } = await import("@testing-library/react");
    const { useFormDraft } = await import("./formDraft");
    const first = renderHook(({ value, dirty }) => useFormDraft("k2", value, { dirty, isValid: isNote, onRestore: () => {} }), {
      initialProps: { value: { text: "" }, dirty: false },
    });
    expect(loadFormDraft("k2", isNote)).toBeNull();
    first.rerender({ value: { text: "書きかけ" }, dirty: true });
    expect(loadFormDraft("k2", isNote)?.value).toEqual({ text: "書きかけ" });
    first.unmount();

    const onRestore = vi.fn();
    const { useState } = await import("react");
    const second = renderHook(() => {
      const [value, setValue] = useState({ text: "" });
      return useFormDraft("k2", value, {
        dirty: value.text !== "",
        isValid: isNote,
        onRestore: (v) => {
          onRestore(v);
          setValue(v);
        },
      });
    });
    expect(onRestore).toHaveBeenCalledWith({ text: "書きかけ" });
    expect(second.result.current.restored).toBe(true);
    // 戻した直後は消さない。
    expect(loadFormDraft("k2", isNote)?.value).toEqual({ text: "書きかけ" });
    const { act } = await import("@testing-library/react");
    act(() => second.result.current.clear());
    expect(loadFormDraft("k2", isNote)).toBeNull();
    expect(second.result.current.restored).toBe(false);
  });
});
