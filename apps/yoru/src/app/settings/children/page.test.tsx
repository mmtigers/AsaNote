// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock はファイル先頭へ巻き上げられるため、モック関数は vi.hoisted() で用意する。
const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  getMyGroup: vi.fn(),
  getGroupMembers: vi.fn(),
  getActiveInvite: vi.fn(),
  createGroup: vi.fn(),
  createInvite: vi.fn(),
  joinGroupByCode: vi.fn(),
  leaveGroup: vi.fn(),
  getChildren: vi.fn(),
  createChild: vi.fn(),
  updateChild: vi.fn(),
  deleteChild: vi.fn(),
  pullFromCloud: vi.fn(),
  saveChildProfileForm: vi.fn(),
}));

vi.mock("@note/core/platform/auth", () => ({ useAuth: mocks.useAuth }));
vi.mock("@note/core/family/db/groups", () => ({
  getMyGroup: mocks.getMyGroup,
  getGroupMembers: mocks.getGroupMembers,
  getActiveInvite: mocks.getActiveInvite,
  createGroup: mocks.createGroup,
  createInvite: mocks.createInvite,
  joinGroupByCode: mocks.joinGroupByCode,
  leaveGroup: mocks.leaveGroup,
}));
vi.mock("@note/core/family/db/children", () => ({
  getChildren: mocks.getChildren,
  createChild: mocks.createChild,
  updateChild: mocks.updateChild,
  deleteChild: mocks.deleteChild,
  clearChildrenCache: vi.fn(),
  MAX_NICKNAME_LENGTH: 30,
}));

// 連絡メモの設定(この画面の一部)は、ここでは扱わない(packages/core の LiaisonSection.test.tsx)。サーバーへは行かせない。
vi.mock("@note/core/childRecord/db/liaisonMemos", () => ({
  fetchLiaisonSettings: vi.fn(async () => new Map()),
  saveLiaisonSettings: vi.fn(),
}));

vi.mock("@/lib/db/notificationSettings", () => ({
  DEFAULT_REMINDER_TIME: "21:00",
  fetchNotificationSettings: vi.fn().mockResolvedValue({ reminderTime: "21:00", enabled: false }),
  saveNotificationSettings: vi.fn(),
  savePushSubscription: vi.fn(),
  removeThisDevicePushSubscription: vi.fn(),
}));

vi.mock("@/lib/db/sync", () => ({ pullFromCloud: mocks.pullFromCloud }));
// 名前・ニックネーム・顔写真・誕生日の保存(core の ChildProfilesSection が使う。#544)。
vi.mock("@note/core/family/db/childProfileForm", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@note/core/family/db/childProfileForm")>()),
  saveChildProfileForm: mocks.saveChildProfileForm,
}));

import ChildrenSettingsPage from "./page";

const ME = "user-me";
const SESSION = { user: { id: ME } } as never;

const GROUP = { id: "g1", name: null, created_by: ME, created_at: "2026-09-01T00:00:00Z" };
const child = (id: string, name: string, birth_date: string | null = null) => ({
  id,
  name,
  created_by: ME,
  created_at: "2026-09-01T00:00:00Z",
  birth_date,
});

// 画面が期待する既定の応答。個々のテストで必要な分だけ上書きする。
function setupSignedIn({ group = null as typeof GROUP | null, children = [] as ReturnType<typeof child>[] } = {}) {
  mocks.useAuth.mockReturnValue({ session: SESSION, loading: false });
  mocks.getMyGroup.mockResolvedValue(group);
  mocks.getGroupMembers.mockResolvedValue([]);
  mocks.getActiveInvite.mockResolvedValue(null);
  mocks.getChildren.mockResolvedValue(children);
}

beforeEach(() => {
  // 実装が失敗経路で console.error を呼ぶので、テスト出力を汚さないよう抑える
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.pullFromCloud.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("設定 › お子さま: 表示の分岐", () => {
  it("未ログインならログインへの導線だけを出し、取得しない", async () => {
    mocks.useAuth.mockReturnValue({ session: null, loading: false });

    render(<ChildrenSettingsPage />);

    await waitFor(() => expect(screen.getByRole("link", { name: "ログインする" })).toBeTruthy());
    expect(screen.queryByPlaceholderText("お子さまの名前")).toBeNull();
    expect(mocks.getChildren).not.toHaveBeenCalled();
  });

  it("取得に失敗してもエラー表示付きで画面自体は使える", async () => {
    setupSignedIn();
    mocks.getChildren.mockRejectedValue(new Error("boom"));

    render(<ChildrenSettingsPage />);

    await waitFor(() => expect(screen.getByText(/お子さまの取得に失敗しました/)).toBeTruthy());
    expect(screen.getByPlaceholderText("お子さまの名前")).toBeTruthy();
  });
});

describe("設定 › お子さま", () => {
  it("追加すると一覧に反映され、入力欄が空に戻る", async () => {
    setupSignedIn();
    mocks.createChild.mockResolvedValue(child("c1", "はなこ"));
    // 追加したあとは一覧を読み直す。
    mocks.getChildren.mockResolvedValueOnce([]).mockResolvedValue([child("c1", "はなこ")]);

    render(<ChildrenSettingsPage />);
    await waitFor(() => expect(screen.getByPlaceholderText("お子さまの名前")).toBeTruthy());

    const input = screen.getByPlaceholderText("お子さまの名前") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "はなこ" } });
    fireEvent.click(screen.getByRole("button", { name: "＋追加" }));

    await waitFor(() => expect(screen.getByText("はなこ")).toBeTruthy());
    expect(mocks.createChild).toHaveBeenCalledWith("はなこ");
    expect(input.value).toBe("");
  });

  it("名前が空白だけなら追加ボタンを押せない", async () => {
    setupSignedIn();

    render(<ChildrenSettingsPage />);
    await waitFor(() => expect(screen.getByPlaceholderText("お子さまの名前")).toBeTruthy());

    fireEvent.change(screen.getByPlaceholderText("お子さまの名前"), { target: { value: "   " } });

    expect((screen.getByRole("button", { name: "＋追加" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("追加に失敗したらエラーを出し、入力を消さない", async () => {
    setupSignedIn();
    mocks.createChild.mockRejectedValue(new Error("boom"));

    render(<ChildrenSettingsPage />);
    await waitFor(() => expect(screen.getByPlaceholderText("お子さまの名前")).toBeTruthy());

    const input = screen.getByPlaceholderText("お子さまの名前") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "はなこ" } });
    fireEvent.click(screen.getByRole("button", { name: "＋追加" }));

    await waitFor(() => expect(screen.getByText(/お子さまの追加に失敗しました/)).toBeTruthy());
    expect(input.value).toBe("はなこ");
  });

  it("名前を変えると一覧が更新され、編集欄が閉じる", async () => {
    setupSignedIn({ children: [child("c1", "はなこ")] });
    mocks.saveChildProfileForm.mockResolvedValue(undefined);

    render(<ChildrenSettingsPage />);
    await waitFor(() => expect(screen.getByText("はなこ")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "直す" }));
    fireEvent.change(screen.getByLabelText("名前"), { target: { value: "花子" } });
    mocks.getChildren.mockResolvedValue([child("c1", "花子")]);
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(screen.getByText("花子")).toBeTruthy());
    expect(mocks.saveChildProfileForm).toHaveBeenCalledWith(
      expect.objectContaining({ id: "c1" }),
      expect.objectContaining({ name: "花子", nickname: "", birthDate: "" }),
      expect.any(String),
    );
    expect(screen.queryByRole("button", { name: "保存" })).toBeNull();
  });

  it("誕生日を見て直せる(ほかのノートと共通の値。#544)", async () => {
    setupSignedIn({ children: [child("c1", "はなこ", "2020-03-01")] });
    mocks.saveChildProfileForm.mockResolvedValue(undefined);

    render(<ChildrenSettingsPage />);
    await waitFor(() => expect(screen.getByText("はなこ")).toBeTruthy());
    expect(screen.getByText(/^いま\d+歳$/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "直す" }));
    const birthday = screen.getByLabelText(/^誕生日/) as HTMLInputElement;
    expect(birthday.value).toBe("2020-03-01");
    fireEvent.change(birthday, { target: { value: "2020-04-02" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(mocks.saveChildProfileForm).toHaveBeenCalled());
    expect(mocks.saveChildProfileForm.mock.calls[0]![1]).toMatchObject({ birthDate: "2020-04-02" });
  });

  it("他の人が登録した子どもは、名前を変えられるが、削除のボタンは出さない(#128)", async () => {
    setupSignedIn({ children: [{ ...child("c1", "はなこ"), created_by: "user-partner" }, child("c2", "たろう")] });

    render(<ChildrenSettingsPage />);
    await waitFor(() => expect(screen.getByText("はなこ")).toBeTruthy());

    // 名前の変更は家族の誰でもできる。削除は、自分が登録した「たろう」の分だけ
    expect(screen.getAllByRole("button", { name: "直す" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "削除" })).toHaveLength(1);
  });

  it("キャンセルすると編集内容を捨てて元の表示に戻る", async () => {
    setupSignedIn({ children: [child("c1", "はなこ")] });

    render(<ChildrenSettingsPage />);
    await waitFor(() => expect(screen.getByText("はなこ")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "直す" }));
    fireEvent.change(screen.getByLabelText("名前"), { target: { value: "花子" } });
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));

    expect(screen.getByText("はなこ")).toBeTruthy();
    expect(mocks.saveChildProfileForm).not.toHaveBeenCalled();
  });

  it("削除は確認ダイアログを経てから実行される", async () => {
    setupSignedIn({ children: [child("c1", "はなこ")] });
    mocks.deleteChild.mockResolvedValue(undefined);

    render(<ChildrenSettingsPage />);
    await waitFor(() => expect(screen.getByText("はなこ")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "削除" }));
    expect(mocks.deleteChild).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog").textContent).toContain("はなこさんを削除");

    mocks.getChildren.mockResolvedValue([]);
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));

    await waitFor(() => expect(screen.queryByText("はなこ")).toBeNull());
    expect(mocks.deleteChild).toHaveBeenCalledWith("c1");
  });

  it("削除確認をキャンセルすれば消えない", async () => {
    setupSignedIn({ children: [child("c1", "はなこ")] });

    render(<ChildrenSettingsPage />);
    await waitFor(() => expect(screen.getByText("はなこ")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "削除" }));
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));

    expect(screen.getByText("はなこ")).toBeTruthy();
    expect(mocks.deleteChild).not.toHaveBeenCalled();
  });
});

