import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: null as unknown, refreshSession: vi.fn(), getSession: vi.fn(), invoke: vi.fn() }));

vi.mock("next/link", () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
vi.mock("../auth", () => ({ useAuth: () => ({ session: mocks.session, loading: false }) }));
vi.mock("../supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: { refreshSession: mocks.refreshSession, getSession: mocks.getSession },
    functions: { invoke: mocks.invoke },
  }),
}));

import { OtherNotes } from "./OtherNotes";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  mocks.session = null;
});

describe("OtherNotes", () => {
  it("未ログインなら、引き継ぎなしの普通のリンク", () => {
    render(<OtherNotes current="asa" />);
    fireEvent.click(screen.getByText("よるノート"));
    expect(screen.getByText("よるノート").closest("a")?.getAttribute("href")).toBe("https://yorunote-mm.vercel.app");
  });

  it("ログイン中は、押すと1回だけ使える引き継ぎのコードを # に載せて開く(token は載せない。#489)", async () => {
    mocks.session = { access_token: "old", refresh_token: "old" };
    mocks.invoke.mockResolvedValue({ data: { code: "c".repeat(43) }, error: null });
    const tab = { opener: {}, location: { href: "" } };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);

    render(<OtherNotes current="asa" />);
    fireEvent.click(screen.getByText("よるノート"));

    await waitFor(() => expect(tab.location.href).toBe(`https://yorunote-mm.vercel.app#handoff-code=${"c".repeat(43)}`));
    expect(mocks.refreshSession).not.toHaveBeenCalled();
  });

  it("「まとめてホーム画面に入れる」で選んで押すと、最初のノートを install=1 つきで開く", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, search: "", assign });
    render(<OtherNotes current="asa" />);
    fireEvent.click(screen.getByText("まとめてホーム画面に入れる"));
    expect(screen.getByRole("button", { name: "入れるノートを選んでください" }).hasAttribute("disabled")).toBe(true);
    // おやノートは選べない(チェックボックスがない)。
    expect(screen.queryByRole("checkbox", { name: "おやノート" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "たびノート" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "よるノート" }));
    fireEvent.click(screen.getByRole("button", { name: "選んだ2個を入れる" }));

    await waitFor(() => expect(assign).toHaveBeenCalled());
    const url = new URL(assign.mock.calls[0]?.[0] as string);
    expect(url.origin).toBe("https://yorunote-mm.vercel.app");
    expect(url.searchParams.get("queue")).toBe("tabi");
    expect(url.searchParams.get("back")).toBe("asa");
    vi.unstubAllGlobals();
  });

  it("選ぶあいだは、手順を出し、入れるボタンを下のタブより前に出す", () => {
    render(<OtherNotes current="asa" />);
    expect(screen.queryByText(/チェックを付けます/)).toBeNull();
    fireEvent.click(screen.getByText("まとめてホーム画面に入れる"));
    expect(screen.getByText(/入れたいノートに、チェックを付けます/)).toBeTruthy();
    expect(screen.getByText(/画面の下の「選んだ○個を入れる」を押します/)).toBeTruthy();
    // 下のタブ(z-40)に隠れないよう、z-50 で固定する。
    expect(screen.getByRole("button", { name: "入れるノートを選んでください" }).closest(".fixed")?.className).toContain("z-50");
  });

  it("インストールから戻ったときは、結果を出して URL から消す", () => {
    window.history.replaceState(null, "", "/settings/apps?installDone=yoru&installSkip=tabi");
    render(<OtherNotes current="asa" />);
    expect(screen.getByRole("status").textContent).toContain("ホーム画面に入れました: よるノート");
    expect(screen.getByRole("status").textContent).toContain("入れなかったノート: たびノート");
    expect(window.location.search).toBe("");
  });

  it("iPhone では、まとめてのインストールのかわりに手順を案内する", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)");
    render(<OtherNotes current="asa" />);
    expect(screen.queryByText("まとめてホーム画面に入れる")).toBeNull();
    expect(screen.getByText(/ホーム画面に追加/)).toBeTruthy();
  });
});

