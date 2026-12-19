import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #488: 夜に開いたまま翌日に戻っても、「今日」が前日のまま残らず、今日の日付で記録できる。
const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: useAuthMock }));
vi.mock("@/lib/db/places", () => ({}));
vi.mock("@note/core/family/db/children", () => ({ getChildren: vi.fn() }));
vi.mock("@note/core/family/db/groups", () => ({ getGroupMembers: vi.fn(), getMyGroup: vi.fn() }));

import { newDraft } from "./record";
import { TabiProvider, useTabi } from "./TabiProvider";

const wrapper = ({ children }: { children: ReactNode }) => <TabiProvider>{children}</TabiProvider>;

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

beforeEach(() => {
  vi.useFakeTimers();
  // 未ログインにして、読み込み(サーバー)を起こさずに「今日」と入力の検査だけを見る
  useAuthMock.mockReturnValue({ session: null, loading: false });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setVisibility("visible");
});

describe("TabiProvider の今日", () => {
  it("開いたまま日付が変わってアプリに戻ると、今日が更新され、今日の日付を未来日として拒否しない", async () => {
    vi.setSystemTime(new Date(2026, 11, 19, 22, 0, 0));
    const { result } = renderHook(() => useTabi(), { wrapper });
    expect(result.current.today).toBe("2026-12-19");

    // バックグラウンドでタイマーが止まっていた想定で、時計だけ翌朝へ進めてから戻る
    vi.setSystemTime(new Date(2026, 11, 20, 7, 30, 0));
    setVisibility("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current.today).toBe("2026-12-20");

    const draft = { ...newDraft(result.current.today), name: "動物園", pref: "兵庫県", rating: 3 as const };
    await act(async () => {
      await result.current.record(draft, [], { placeId: crypto.randomUUID(), visitId: crypto.randomUUID() });
    });
    expect(result.current.error).toBeNull();
  });
});
