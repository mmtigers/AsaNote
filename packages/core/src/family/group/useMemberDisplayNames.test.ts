import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { useMemberDisplayNames } from "./useMemberDisplayNames";

describe("useMemberDisplayNames(#545)", () => {
  it("呼び名を読み込み、key が変わったら読み直す", async () => {
    const load = vi.fn().mockResolvedValueOnce(new Map([["u2", "パパ"]])).mockResolvedValueOnce(new Map([["u2", "おとうさん"]]));
    const { result, rerender } = renderHook(({ key }) => useMemberDisplayNames(load, key), { initialProps: { key: "me:g1" as string | null } });
    await waitFor(() => expect(result.current?.get("u2")).toBe("パパ"));
    rerender({ key: "me:g2" });
    await waitFor(() => expect(result.current?.get("u2")).toBe("おとうさん"));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("未ログイン(key が null)なら読まない。読めなかったときは undefined のまま", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const load = vi.fn().mockRejectedValue(new Error("offline"));
    const { result, rerender } = renderHook(({ key }) => useMemberDisplayNames(load, key), { initialProps: { key: null as string | null } });
    expect(load).not.toHaveBeenCalled();
    rerender({ key: "me:g1" });
    await waitFor(() => expect(load).toHaveBeenCalled());
    expect(result.current).toBeUndefined();
  });
});
