import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ withSessionHandoff: vi.fn(async (url: string) => url) }));
vi.mock("../handoffLink", () => ({ withSessionHandoff: mocks.withSessionHandoff }));

import { InstallBridge } from "./InstallBridge";

const assign = vi.fn();

beforeEach(() => {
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
