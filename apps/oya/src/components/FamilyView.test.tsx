import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Member } from "@/lib/db/family";

const mocks = vi.hoisted(() => ({
  fetchFamilyMembers: vi.fn(),
  fetchActiveInvites: vi.fn(),
  createInvite: vi.fn(),
  deleteInvite: vi.fn(),
  removeMember: vi.fn(),
  setMemberRole: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock("@/lib/db/family", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/family")>()),
  fetchFamilyMembers: mocks.fetchFamilyMembers,
  fetchActiveInvites: mocks.fetchActiveInvites,
  createInvite: mocks.createInvite,
  deleteInvite: mocks.deleteInvite,
  removeMember: mocks.removeMember,
  setMemberRole: mocks.setMemberRole,
}));

import { FamilyView, roleChangeMessage } from "./FamilyView";

const admin: Member = { userId: "a", familyId: "f", role: "admin", displayName: "長男", joinedAt: "1" };
const father: Member = { userId: "p", familyId: "f", role: "parent", displayName: "父", joinedAt: "2" };
const viewer: Member = { userId: "v", familyId: "f", role: "viewer", displayName: "長女", joinedAt: "3" };

beforeEach(() => {
  mocks.fetchFamilyMembers.mockResolvedValue([admin, father, viewer]);
  mocks.fetchActiveInvites.mockResolvedValue([]);
  mocks.createInvite.mockResolvedValue("ABCD2345");
  mocks.removeMember.mockResolvedValue(undefined);
  mocks.setMemberRole.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FamilyView(家族管理者)", () => {
  it("招待コードを発行して表示する", async () => {
    render(<FamilyView me={admin} onChanged={vi.fn()} />);
    await screen.findByText("父");
    fireEvent.change(screen.getByLabelText("役割"), { target: { value: "parent" } });
    fireEvent.change(screen.getByLabelText(/呼び名/), { target: { value: "母" } });
    fireEvent.click(screen.getByRole("button", { name: "招待コードを発行する" }));
    expect(await screen.findByText("ABCD2345")).toBeTruthy();
    expect(mocks.createInvite).toHaveBeenCalledWith("parent", "母");
  });

  it("発行したコードと、発行済みの一覧の各行に「コピー」がある(#574)", async () => {
    mocks.fetchActiveInvites.mockResolvedValue([
      { id: "i1", code: "WXYZ6789", role: "viewer", displayName: "次女", expiresAt: "2026-10-18T05:00:00Z", usedAt: null },
    ]);
    render(<FamilyView me={admin} onChanged={vi.fn()} />);
    await screen.findByText("WXYZ6789");
    expect(screen.getByRole("button", { name: "招待コード WXYZ6789 をコピー" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/呼び名/), { target: { value: "母" } });
    fireEvent.click(screen.getByRole("button", { name: "招待コードを発行する" }));
    expect(await screen.findByRole("button", { name: "招待コード ABCD2345 をコピー" })).toBeTruthy();
  });

  it("ほかのメンバーの役割は、確かめてから変え、変えたことを知らせる(#575)", async () => {
    render(<FamilyView me={admin} onChanged={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText("長女さんの役割"), { target: { value: "admin" } });
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toMatch(/長女さんを家族管理者にしますか\?長女さんは、招待や写真の管理ができるようになります。/);
    expect(mocks.setMemberRole).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "変える" }));
    await vi.waitFor(() => expect(mocks.setMemberRole).toHaveBeenCalledWith("v", "admin"));
    expect((await screen.findByRole("status")).textContent).toBe("長女さんの役割を「家族管理者」に変えました。");
  });

  it("役割の確認で「やめる」を押すと保存せず、選択は元の役割のまま(#575)", async () => {
    render(<FamilyView me={admin} onChanged={vi.fn()} />);
    const select = (await screen.findByLabelText("父さんの役割")) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "viewer" } });
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toMatch(/父さんを家族閲覧者にしますか\?父さんは、毎日の記録をつけることができなくなります。/);
    fireEvent.click(within(dialog).getByRole("button", { name: "やめる" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocks.setMemberRole).not.toHaveBeenCalled();
    expect(select.value).toBe("parent");
  });

  it("メンバーを外すときは確認してから", async () => {
    render(<FamilyView me={admin} onChanged={vi.fn()} />);
    const item = (await screen.findByText("父")).closest("li")!;
    fireEvent.click(within(item).getByRole("button", { name: "家族から外す" }));
    expect(mocks.removeMember).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "外す" }));
    await vi.waitFor(() => expect(mocks.removeMember).toHaveBeenCalledWith("p"));
  });

  it("最後の家族管理者が抜けようとすると、サーバーの拒否を案内する", async () => {
    mocks.removeMember.mockRejectedValue({ message: "last_admin" });
    render(<FamilyView me={admin} onChanged={vi.fn()} />);
    await screen.findByText("父");
    fireEvent.click(screen.getByRole("button", { name: "家族から抜ける" }));
    fireEvent.click(screen.getByRole("button", { name: "抜ける" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/家族管理者が誰もいなくなる/);
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});

describe("FamilyView(親・閲覧者)", () => {
  it("メンバーの一覧だけで、招待・役割の変更・外す操作は出さない", async () => {
    render(<FamilyView me={father} onChanged={vi.fn()} />);
    await screen.findByText("長男");
    expect(screen.queryByRole("button", { name: "招待コードを発行する" })).toBeNull();
    expect(screen.queryByRole("button", { name: "家族から外す" })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(mocks.fetchActiveInvites).not.toHaveBeenCalled();
  });

  it("自分で家族から抜け、所属を読み直してホームへ戻る", async () => {
    const onChanged = vi.fn().mockResolvedValue(undefined);
    render(<FamilyView me={father} onChanged={onChanged} />);
    await screen.findByText("長男");
    fireEvent.click(screen.getByRole("button", { name: "家族から抜ける" }));
    fireEvent.click(screen.getByRole("button", { name: "抜ける" }));
    await vi.waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/"));
    expect(mocks.removeMember).toHaveBeenCalledWith("p");
    expect(onChanged).toHaveBeenCalled();
  });
});

describe("roleChangeMessage(#575)", () => {
  it("変えると何ができなくなり、何ができるようになるかを書く", () => {
    expect(roleChangeMessage(admin, "parent")).toBe(
      "長男さんを親(記録する人)にしますか?長男さんは、招待や写真の管理ができなくなります。毎日の記録をつけることができるようになります。"
    );
    expect(roleChangeMessage(admin, "viewer")).toBe("長男さんを家族閲覧者にしますか?長男さんは、招待や写真の管理ができなくなります。");
    expect(roleChangeMessage(viewer, "parent")).toBe("長女さんを親(記録する人)にしますか?長女さんは、毎日の記録をつけることができるようになります。");
  });
});
