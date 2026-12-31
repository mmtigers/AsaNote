import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  withSessionHandoff: vi.fn(async (url: string) => url),
  getSession: vi.fn(async (): Promise<{ data: { session: object | null } }> => ({ data: { session: {} } })),
}));
vi.mock("../handoffLink", () => ({ withSessionHandoff: mocks.withSessionHandoff }));
vi.mock("../supabase/client", () => ({ getSupabaseClient: () => ({ auth: { getSession: mocks.getSession } }) }));

import { InstallBridge } from "./InstallBridge";

const assign = vi.fn();

beforeEach(() => {
  // 「1回だけ」の返事が前のテストから残らないよう、毎回もとに戻す(既定はログインしている)。
  mocks.getSession.mockReset();
  mocks.getSession.mockResolvedValue({ data: { session: {} } });
  vi.useFakeTimers();
  vi.stubGlobal("location", { ...window.location, search: "?install=1&back=asa&queue=tabi&done=gohan", assign });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function promptEvent(outcome: "accepted" | "dismissed") {
  const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
  event.prompt = vi.fn(async () => {});
  event.userChoice = Promise.resolve({ outcome });
  return event;
}

describe("InstallBridge", () => {
  it("install=1 でなければ、何も出さない", () => {
    vi.stubGlobal("location", { ...window.location, search: "" });
    const { container } = render(<InstallBridge appId="yoru" />);
    expect(container.innerHTML).toBe("");
  });

  it("ダイアログを出せるようになったら「ホーム画面に入れる」を出し、入れたら次のノートへ進む", async () => {
    render(<InstallBridge appId="yoru" />);
    expect(screen.getByText("まとめてインストール 2 / 3")).toBeTruthy();
    const event = promptEvent("accepted");
    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByText("ホーム画面に入れる"));
    });
    expect(event.prompt).toHaveBeenCalled();
    const url = new URL(assign.mock.calls[0]?.[0] as string);
    expect(url.origin).toBe("https://tabi-note-two.vercel.app");
    expect(url.searchParams.get("done")).toBe("gohan,yoru");
  });

  it("断ったら進まず、「次へ」で飛ばした扱いにして進む", async () => {
    render(<InstallBridge appId="yoru" />);
    act(() => {
      window.dispatchEvent(promptEvent("dismissed"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("ホーム画面に入れる"));
    });
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByText(/入れませんでした/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByText("次へ"));
    });
    expect(new URL(assign.mock.calls[0]?.[0] as string).searchParams.get("skip")).toBe("yoru");
  });

  it("ダイアログが来ないまま時間が過ぎたら、入れられないと案内して「次へ」だけにする", () => {
    render(<InstallBridge appId="yoru" />);
    expect(screen.queryByText("ホーム画面に入れる")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByText(/すでに入っているか/)).toBeTruthy();
    expect(screen.getByText("次へ")).toBeTruthy();
  });

  it("appinstalled でも、入れたものとして次へ進む", async () => {
    render(<InstallBridge appId="yoru" />);
    await act(async () => {
      window.dispatchEvent(new Event("appinstalled"));
    });
    expect(new URL(assign.mock.calls[0]?.[0] as string).searchParams.get("done")).toBe("gohan,yoru");
  });

  describe("ログインの引き継ぎ(#695)", () => {
    async function skipToNext() {
      render(<InstallBridge appId="yoru" />);
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      await act(async () => {
        fireEvent.click(screen.getByText("次へ"));
      });
    }

    it("ログインしていなければ、引き継がない(コードを作りに行かない)", async () => {
      mocks.getSession.mockResolvedValueOnce({ data: { session: null } });
      await skipToNext();
      expect(mocks.withSessionHandoff).toHaveBeenCalledWith(expect.any(String), null, false);
    });

    it("ログインしていれば、引き継ぐ", async () => {
      await skipToNext();
      expect(mocks.withSessionHandoff).toHaveBeenCalledWith(expect.any(String), null, true);
    });

    it("引き継ぎのコード付きで開かれたら、セッションがまだ無くても引き継ぐ", async () => {
      vi.stubGlobal("location", { ...window.location, search: "?install=1&back=asa&queue=tabi&done=gohan", hash: `#handoff-code=${"a".repeat(43)}`, assign });
      mocks.getSession.mockResolvedValueOnce({ data: { session: null } });
      await skipToNext();
      expect(mocks.withSessionHandoff).toHaveBeenCalledWith(expect.any(String), null, true);
    });

    it("セッションを確かめられなければ、引き継ぐ側に倒す", async () => {
      mocks.getSession.mockRejectedValueOnce(new Error("not configured"));
      await skipToNext();
      expect(mocks.withSessionHandoff).toHaveBeenCalledWith(expect.any(String), null, true);
    });
  });

  it("最後のノートを終えると、始めたノートの設定へ戻る", async () => {
    vi.stubGlobal("location", { ...window.location, search: "?install=1&back=asa", assign });
    render(<InstallBridge appId="tabi" />);
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    await act(async () => {
      fireEvent.click(screen.getByText("終わる"));
    });
    expect(assign.mock.calls[0]?.[0]).toBe("https://asa-note.vercel.app/settings/apps?installSkip=tabi");
  });
});
