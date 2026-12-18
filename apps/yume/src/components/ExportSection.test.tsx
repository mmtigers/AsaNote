import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ links: vi.fn(), comments: vi.fn(), members: vi.fn(), download: vi.fn() }));
vi.mock("@/lib/db/exportData", () => ({ listAllLinks: mocks.links, listAllComments: mocks.comments }));
vi.mock("@note/core/family/db/groups", () => ({ getGroupMembers: mocks.members }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));
vi.mock("@/lib/exportDreams", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exportDreams")>()),
  downloadExport: mocks.download,
}));

import { ExportSection } from "./ExportSection";
import type { Dream } from "@/lib/dreams";

const DREAM: Dream = {
  id: "d1",
  createdBy: "u1",
  title: "旅行",
  memo: "",
  label: "family",
  when: { kind: "undecided", year: null, age: null, childId: null, userId: null, trigger: null },
  color: null,
  emoji: null,
  fulfilledOn: null,
  fulfilledNote: null,
  createdAt: "2026-01-01T00:00:00Z",
};

function renderSection(dreams: Dream[] = [DREAM]) {
  return render(<ExportSection dreams={dreams} people={[]} names={new Map()} me="u1" today="2026-12-10" currentYear={2026} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.links.mockResolvedValue([]);
  mocks.comments.mockResolvedValue([]);
  mocks.members.mockResolvedValue([{ user_id: "u1" }]);
});
afterEach(cleanup);

describe("ExportSection", () => {
  it("CSV を選んだまま押すと、CSV をダウンロードする", async () => {
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "yume-note-2026-12-10.csv を書き出す" }));
    await waitFor(() => expect(mocks.download).toHaveBeenCalledTimes(1));
    const [rows, today, format] = mocks.download.mock.calls[0] ?? [];
    expect(rows).toHaveLength(1);
    expect(today).toBe("2026-12-10");
    expect(format).toBe("csv");
  });

  it("Markdown に切り替えると、ボタンの名前もファイルも変わる", async () => {
    renderSection();
    fireEvent.click(screen.getByRole("radio", { name: /Markdown/ }));
    fireEvent.click(screen.getByRole("button", { name: "yume-note-2026-12-10.md を書き出す" }));
    await waitFor(() => expect(mocks.download).toHaveBeenCalled());
    expect(mocks.download.mock.calls[0]?.[2]).toBe("md");
  });

  it("家族の一覧が読めなくても、書き出しは続ける", async () => {
    mocks.members.mockRejectedValue(new Error("boom"));
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: /書き出す/ }));
    await waitFor(() => expect(mocks.download).toHaveBeenCalled());
  });

  it("リンクやコメントが読めなければ、ダウンロードせずにエラーを出す", async () => {
    mocks.comments.mockRejectedValue(new Error("boom"));
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: /書き出す/ }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it("ゆめが0件なら、押せずに案内を出す", () => {
    renderSection([]);
    expect(screen.getByText("書き出すゆめがありません。")).toBeTruthy();
    expect((screen.getByRole("button", { name: /書き出す/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("条件で絞った件数を出し、絞ったゆめだけを書き出す", async () => {
    const fulfilled: Dream = { ...DREAM, id: "d2", title: "叶った", fulfilledOn: "2026-05-01", createdAt: "2026-03-10T03:00:00Z" };
    renderSection([DREAM, fulfilled]);
    expect(screen.getByRole("status").textContent).toBe("2件を書き出します(全2件)");
    fireEvent.click(within(screen.getByRole("group", { name: "状態" })).getByRole("button", { name: "叶った" }));
    expect(screen.getByRole("status").textContent).toBe("1件を書き出します(全2件)");
    fireEvent.click(screen.getByRole("button", { name: /書き出す/ }));
    await waitFor(() => expect(mocks.download).toHaveBeenCalled());
    const rows = mocks.download.mock.calls[0]?.[0] as { title: string }[];
    expect(rows.map((r) => r.title)).toEqual(["叶った"]);
  });

  it("日付を指定すると、日付の入力が出る。条件に合うゆめが無ければ、押せずに案内を出す", () => {
    renderSection();
    expect(screen.queryByLabelText("はじめの日")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "日付を指定" }));
    fireEvent.change(screen.getByLabelText("はじめの日"), { target: { value: "2030-01-01" } });
    expect(screen.getByText(/条件に合うゆめがありません/)).toBeTruthy();
    expect((screen.getByRole("button", { name: /書き出す/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
