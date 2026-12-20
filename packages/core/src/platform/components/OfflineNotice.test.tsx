import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { OfflineNotice } from "./OfflineNotice";

function setOnLine(value: boolean) {
  Object.defineProperty(window.navigator, "onLine", { value, configurable: true });
}

afterEach(() => {
  cleanup();
  setOnLine(true);
});

describe("OfflineNotice(#647)", () => {
  it("オフラインで開くと帯が出て、online イベントで消える", () => {
    setOnLine(false);
    render(<OfflineNotice />);
    expect(screen.getByRole("status").textContent).toContain("いま通信できません");
    act(() => {
      setOnLine(true);
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("使っている途中で切れると帯が出る", () => {
    render(<OfflineNotice />);
    expect(screen.queryByRole("status")).toBeNull();
    act(() => {
      setOnLine(false);
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("status")).toBeTruthy();
  });
});
