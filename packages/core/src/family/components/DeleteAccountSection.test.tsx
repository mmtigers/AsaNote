import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), signOut: vi.fn() }));
vi.mock("../../platform/supabase/client", () => ({
  getSupabaseClient: () => ({ functions: { invoke: mocks.invoke }, auth: { signOut: mocks.signOut } }),
}));

import { DeleteAccountSection } from "./DeleteAccountSection";
import { noteApps, type NoteApp } from "../../platform/noteApps";

function renderSection() {
  const prepare = vi.fn().mockResolvedValue(undefined);
  const clearLocal = vi.fn().mockResolvedValue(undefined);
  render(<DeleteAccountSection appId="asa" exportHref="/export" prepare={prepare} clearLocal={clearLocal} />);
  return { prepare, clearLocal };
}

function openAndType(text: string) {
  fireEvent.click(screen.getByRole("button", { name: "退会する(アカウントと記録をすべて削除)" }));
  fireEvent.change(screen.getByLabelText(/と入力してください/), { target: { value: text } });
}

describe("DeleteAccountSection(#290)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.invoke.mockResolvedValue({ data: { ok: true }, error: null });
    mocks.signOut.mockResolvedValue({ error: null });
  });
  afterEach(cleanup);

  it("消えるもの(同じアカウントの全ノート)と、書き出しへの案内を示す", () => {
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "退会する(アカウントと記録をすべて削除)" }));
    expect(screen.getByText("あさノート、よるノート、かざるノート、ゆめノート、かでんノート、ごはんノート、いえノート、お酒ノート、えいがノート、たびノート")).toBeTruthy();
    expect(screen.getByText(/パートナーに引き継がれます/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "書き出し" }).getAttribute("href")).toBe("/export");
    expect(screen.getByText(/ほかのノートの記録も残したいときは/)).toBeTruthy();
  });

  it("消えるノートは noteApps から作る: いま開いているノートが先頭で、おやノートは並ばない(#513)", () => {
    render(<DeleteAccountSection appId="tabi" exportHref="/settings/data" clearLocal={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "退会する(アカウントと記録をすべて削除)" }));
    const listed = screen.getByText(/^たびノート、/).textContent ?? "";
    const expected = noteApps.filter((a) => a.id !== "oya").map((a) => a.title);
    expect(listed.split("、").sort()).toEqual([...expected].sort());
    expect(listed).not.toContain("おやノート");
  });

  it("noteApps にノートを足すと、アプリ側を変えずに一覧にも出る(#513)", () => {
    // 一覧そのものに1つ足して描く(凍結していない配列なので、テストの間だけ足して戻す)。
    const list = noteApps as unknown as NoteApp[];
    list.push({ id: "hon" as NoteApp["id"], icon: "📕", title: "ほんノート", description: "", url: null });
    try {
      render(<DeleteAccountSection appId="asa" exportHref="/export" clearLocal={vi.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: "退会する(アカウントと記録をすべて削除)" }));
      expect(screen.getByText(/^あさノート、/).textContent).toMatch(/、ほんノート$/);
    } finally {
      list.pop();
    }
  });

  it("書き出しの無いアプリは、手元に残す方法の案内を出す(#513)", () => {
    render(<DeleteAccountSection appId="sakuhin" noExportNote="作品の写真は、先に端末に保存してください。" clearLocal={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "退会する(アカウントと記録をすべて削除)" }));
    expect(screen.getByText("作品の写真は、先に端末に保存してください。")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "書き出し" })).toBeNull();
  });

  it("note を渡すと、消えるノートの一覧の下に補足として出す", () => {
    render(<DeleteAccountSection appId="eiga" exportHref="/settings/data" note="家族が付けた記録は、家族に残ります" clearLocal={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "退会する(アカウントと記録をすべて削除)" }));
    expect(screen.getByText("家族が付けた記録は、家族に残ります")).toBeTruthy();
  });

  it("details を渡すと、コメントの扱いの項目を差し替える(既定の文は出さない)", () => {
    render(<DeleteAccountSection appId="yume" exportHref="/settings/export" details={<>コメントは家族の画面に残ります</>} clearLocal={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "退会する(アカウントと記録をすべて削除)" }));
    expect(screen.getByText("コメントは家族の画面に残ります")).toBeTruthy();
    expect(screen.queryByText(/パートナーの画面からも見えなくなります/)).toBeNull();
  });

  it("details を渡さなければ、これまでどおりの文を出す", () => {
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "退会する(アカウントと記録をすべて削除)" }));
    expect(screen.getByText(/パートナーの画面からも見えなくなります/)).toBeTruthy();
  });

  it("確認の文言を入力するまで、退会のボタンは押せない", () => {
    renderSection();
    openAndType("退会");
    expect((screen.getByRole("button", { name: "退会する" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/と入力してください/), { target: { value: "退会する" } });
    expect((screen.getByRole("button", { name: "退会する" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("退会すると、準備 → 削除の関数 → この端末のデータの消去の順に行い、完了を伝える", async () => {
    const { prepare, clearLocal } = renderSection();
    openAndType("退会する");
    fireEvent.click(screen.getByRole("button", { name: "退会する" }));
    expect(await screen.findByText("退会しました")).toBeTruthy();
    expect(mocks.invoke).toHaveBeenCalledWith("delete-account", { body: { confirm: "退会する" } });
    expect(prepare.mock.invocationCallOrder[0]).toBeLessThan(mocks.invoke.mock.invocationCallOrder[0]!);
    expect(mocks.invoke.mock.invocationCallOrder[0]).toBeLessThan(clearLocal.mock.invocationCallOrder[0]!);
  });

  it("削除に失敗したら、理由を出し、この端末のデータは消さない", async () => {
    mocks.invoke.mockResolvedValue({ data: { ok: false, message: "退会の処理に失敗しました。時間をおいてもう一度お試しください" }, error: null });
    const { clearLocal } = renderSection();
    openAndType("退会する");
    fireEvent.click(screen.getByRole("button", { name: "退会する" }));
    expect((await screen.findByRole("alert")).textContent).toContain("時間をおいて");
    expect(clearLocal).not.toHaveBeenCalled();
  });

  it("準備(Push の解除など)に失敗しても、退会は続ける", async () => {
    const { prepare } = renderSection();
    prepare.mockRejectedValue(new Error("push"));
    openAndType("退会する");
    fireEvent.click(screen.getByRole("button", { name: "退会する" }));
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalled());
    expect(await screen.findByText("退会しました")).toBeTruthy();
  });

  it("完了を閉じると、この端末のセッションだけを捨てて最初の画面へ戻る", async () => {
    const replace = vi.fn();
    vi.stubGlobal("location", { ...window.location, replace });
    renderSection();
    openAndType("退会する");
    fireEvent.click(screen.getByRole("button", { name: "退会する" }));
    fireEvent.click(await screen.findByRole("button", { name: "閉じる" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
    vi.unstubAllGlobals();
  });
});
