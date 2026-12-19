import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const reportMock = vi.fn();
vi.mock("../clientErrors", () => ({
  reportClientError: (...args: unknown[]) => reportMock(...args),
}));

const { ErrorView } = await import("./ErrorView");

afterEach(() => {
  cleanup();
  reportMock.mockClear();
});

describe("ErrorView", () => {
  const error = Object.assign(new Error("boom"), { digest: "d1" });

  it("既定の文言(記録は端末に保存されている)を出す", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<ErrorView error={error} retry={() => {}} />);
    expect(screen.getByText(/記録はこの端末に保存されている/)).toBeTruthy();
    expect(reportMock).not.toHaveBeenCalled();
  });

  it("message を渡すと、その文言に差し替わる", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<ErrorView error={error} retry={() => {}} message="「やり直す」を押すと、元に戻ることがあります。" />);
    expect(screen.getByText("「やり直す」を押すと、元に戻ることがあります。")).toBeTruthy();
    expect(screen.queryByText(/記録はこの端末に保存されている/)).toBeNull();
  });

  it("app を渡すと error-boundary として送る(app を渡さなければ送らない)", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<ErrorView error={error} retry={() => {}} app="sakuhin" appVersion="1.0.0" />);
    expect(reportMock).toHaveBeenCalledWith("sakuhin", "error-boundary", error, "1.0.0");
  });

  it("「やり直す」で retry を呼び、「ホームへ戻る」は / へのリンク(#540)", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const retry = vi.fn();
    render(<ErrorView error={error} retry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "やり直す" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "ホームへ戻る" }).getAttribute("href")).toBe("/");
  });

  it("説明文は本文の色(--ink)で出す(--surface-2 の上で読めるように。#540)", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<ErrorView error={error} retry={() => {}} />);
    expect(screen.getByText(/記録はこの端末に保存されている/).className).toContain("text-[var(--ink)]");
  });
});
