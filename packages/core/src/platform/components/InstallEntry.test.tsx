import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: null as unknown }));
vi.mock("../auth", () => ({ useAuth: () => ({ session: mocks.session, loading: false }) }));
vi.mock("../supabase/client", () => ({
  getSupabaseClient: () => ({ auth: { refreshSession: async () => ({ data: { session: null } }), getSession: async () => ({ data: { session: null } }) } }),
}));

import { InstallEntry } from "./InstallEntry";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
  mocks.session = null;
});

describe("InstallEntry(未ログインの人向けの入口)", () => {
  it("ログインなしで、おやノート以外のノートが選べる", () => {
    render(<InstallEntry current="asa" />);
    expect(screen.getByRole("checkbox", { name: "あさノート" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "たびノート" })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: "おやノート" })).toBeNull();
    expect(screen.getByRole("button", { name: "入れるノートを選んでください" }).hasAttribute("disabled")).toBe(true);
  });

  it("「入れる」ボタンは、下のタブ(z-40)に隠れないよう z-50 で固定する", () => {
    render(<InstallEntry current="asa" />);
    expect(screen.getByRole("button", { name: "入れるノートを選んでください" }).closest(".fixed")?.className).toContain("z-50");
  });

  it("選んで押すと、最初のノートを entry つきで開く", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, search: "", assign });
    render(<InstallEntry current="asa" />);
    fireEvent.click(screen.getByRole("checkbox", { name: "たびノート" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "よるノート" }));
    fireEvent.click(screen.getByRole("button", { name: "選んだ2個を入れる" }));

    await waitFor(() => expect(assign).toHaveBeenCalled());
    const url = new URL(assign.mock.calls[0]?.[0] as string);
    expect(url.origin).toBe("https://yorunote-mm.vercel.app");
    expect(url.searchParams.get("entry")).toBe("1");
    expect(url.searchParams.get("back")).toBe("asa");
    expect(url.searchParams.get("queue")).toBe("tabi");
  });

  it("「すべて選ぶ」で全部を選び、もう一度押すと外す", () => {
    render(<InstallEntry current="asa" />);
    fireEvent.click(screen.getByRole("button", { name: "すべて選ぶ" }));
    expect(screen.getByRole("button", { name: /^選んだ10個を入れる$/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "選びなおす" }));
    expect(screen.getByRole("button", { name: "入れるノートを選んでください" })).toBeTruthy();
  });

  it("戻ってきたときは、結果を出して URL から消す", () => {
    window.history.replaceState(null, "", "/install?installDone=yoru&installSkip=tabi");
    render(<InstallEntry current="asa" />);
    expect(screen.getByRole("status").textContent).toContain("ホーム画面に入れました: よるノート");
    expect(window.location.search).toBe("");
  });

  it("iPhone では、まとめてのインストールのかわりに手順を案内する", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)");
    render(<InstallEntry current="asa" />);
    expect(screen.getByText(/ホーム画面に追加/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /入れるノート|個を入れる/ })).toBeNull();
  });
});
