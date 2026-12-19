import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const reportMock = vi.fn();
vi.mock("../clientErrors", () => ({
  reportClientError: (...args: unknown[]) => reportMock(...args),
}));

const { GlobalErrorView } = await import("./GlobalErrorView");

afterEach(() => {
  cleanup();
  reportMock.mockClear();
  vi.restoreAllMocks();
});

const light = { bg: "#fff", surface: "#eee", ink: "#111", sub: "#666", accent: "#f00", accentInk: "#fff" };
const dark = { bg: "#000", surface: "#222", ink: "#eee", sub: "#aaa", accent: "#f88", accentInk: "#000" };

// <html> / <body> を自分で持つ部品なので、テストの入れ物(<div>)の中では React が入れ子の警告を console.error に出す。黙らせて見る。
function renderView(props: Partial<Parameters<typeof GlobalErrorView>[0]> = {}) {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const error = Object.assign(new Error("boom"), { digest: "d1" });
  const retry = vi.fn();
  const view = render(<GlobalErrorView error={error} retry={retry} appName="テストノート" light={light} {...props} />);
  return { error, retry, ...view };
}

describe("GlobalErrorView", () => {
  it("app を渡すと、ルートのエラーを error-boundary として送る(#485)", () => {
    const { error } = renderView({ app: "kaden", appVersion: "1.2.3" });
    expect(reportMock).toHaveBeenCalledWith("kaden", "error-boundary", error, "1.2.3");
  });

  it("app を渡さなければ送らない", () => {
    renderView();
    expect(reportMock).not.toHaveBeenCalled();
  });

  it("既定の文言・エラーID・やり直すボタンを出す", () => {
    const { retry } = renderView();
    expect(screen.getByText(/記録はこの端末に保存されている/)).toBeTruthy();
    expect(screen.getByText("エラーID: d1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "やり直す" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("message を渡すと、その文言に差し替わる", () => {
    renderView({ message: "「やり直す」を押すと、元に戻ることがあります。" });
    expect(screen.getByText("「やり直す」を押すと、元に戻ることがあります。")).toBeTruthy();
    expect(screen.queryByText(/記録はこの端末に保存されている/)).toBeNull();
  });

  it("配色を CSS 変数で入れ、dark を渡したときだけ暗い表示の配色を足す", () => {
    const { container, unmount } = renderView();
    const css = container.querySelector("style")?.textContent ?? "";
    expect(css).toContain("--ge-accent: #f00;");
    expect(css).not.toContain("prefers-color-scheme: dark");
    unmount();
    const withDark = renderView({ dark });
    const darkCss = withDark.container.querySelector("style")?.textContent ?? "";
    expect(darkCss).toContain("@media (prefers-color-scheme: dark)");
    expect(darkCss).toContain("--ge-accent: #f88;");
  });

  it("タイトルにアプリの名前を入れる", () => {
    renderView();
    expect(document.title || document.querySelector("title")?.textContent).toBe("エラーが発生しました | テストノート");
  });
});
