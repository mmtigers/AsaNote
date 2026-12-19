import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ saveChildProfile: vi.fn(), createChild: vi.fn(), deleteChild: vi.fn() }));
vi.mock("../db/childProfileForm", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../db/childProfileForm")>()),
  saveChildProfileForm: mocks.saveChildProfile,
}));
vi.mock("../db/children", () => ({ createChild: mocks.createChild, deleteChild: mocks.deleteChild, MAX_NICKNAME_LENGTH: 30 }));
vi.mock("../../platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { ChildProfilesSection } from "./ChildProfilesSection";
import type { Child as ChildProfile } from "../types/group";

const hana: ChildProfile = { id: "c1", name: "はな", created_by: "me", created_at: "x", birth_date: "2021-08-20" };
const sota: ChildProfile = { id: "c2", name: "そうた", created_by: "partner", created_at: "y", birth_date: null };

function setup() {
  const onChanged = vi.fn().mockResolvedValue(undefined);
  const onError = vi.fn();
  render(<ChildProfilesSection profiles={[hana, sota]} currentUserId="me" onChanged={onChanged} onError={onError} intro="はなとそうたのためのせつめい" birthdayHint="任意。テスト用" deleteNote="テスト用の注意です。" />);
  return { onChanged, onError };
}

beforeEach(() => {
  // 「今日」は端末の日付。保存に渡る日付を固定するため、Date だけ止める。
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 4, 12, 0, 0));
  Object.values(mocks).forEach((m) => m.mockReset());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ChildProfilesSection", () => {
  it("いまの年齢を出す(誕生日が無ければ未設定と出す)", () => {
    setup();
    expect(screen.getByText("いま5歳")).toBeTruthy();
    expect(screen.getByText("誕生日は未設定")).toBeTruthy();
  });

  it("「直す」は家族の誰でも、「削除」は登録した人の子どもだけ", () => {
    setup();
    expect(screen.getAllByRole("button", { name: "直す" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "削除" })).toHaveLength(1);
  });

  it("名前・誕生日を保存すると、一覧を読み直して編集欄を閉じる", async () => {
    mocks.saveChildProfile.mockResolvedValue(undefined);
    const { onChanged } = setup();

    fireEvent.click(screen.getAllByRole("button", { name: "直す" })[1]!);
    fireEvent.change(screen.getByLabelText(/^誕生日/), { target: { value: "2019-06-03" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mocks.saveChildProfile).toHaveBeenCalledWith(
      sota,
      { name: "そうた", nickname: "", photo: undefined, birthDate: "2019-06-03" },
      "2026-12-04",
    );
    expect(screen.queryByRole("button", { name: "保存" })).toBeNull();
  });

  it("保存に失敗したら、編集欄を残してエラーを伝える", async () => {
    mocks.saveChildProfile.mockRejectedValue(new Error("誕生日に未来の日付は入れられません"));
    const { onChanged, onError } = setup();

    fireEvent.click(screen.getAllByRole("button", { name: "直す" })[0]!);
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(onError).toHaveBeenCalledWith(expect.stringContaining("誕生日に未来の日付は入れられません")));
    expect(onChanged).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "保存" })).toBeTruthy();
  });

  it("削除は確認の後に行い、ほかのアプリからも消えることを伝える", async () => {
    mocks.deleteChild.mockResolvedValue(undefined);
    const { onChanged } = setup();

    fireEvent.click(screen.getByRole("button", { name: "削除" }));
    expect(mocks.deleteChild).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog").textContent).toContain("ほかのノートからも削除されます");
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mocks.deleteChild).toHaveBeenCalledWith("c1");
  });

  it("ニックネームを入れて保存できる", async () => {
    mocks.saveChildProfile.mockResolvedValue(undefined);
    const { onChanged } = setup();
    fireEvent.click(screen.getAllByRole("button", { name: "直す" })[0]!);
    fireEvent.change(screen.getByLabelText(/^ニックネーム/), { target: { value: "はーちゃん" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mocks.saveChildProfile).toHaveBeenCalledWith(hana, expect.objectContaining({ nickname: "はーちゃん", photo: undefined }), "2026-12-04");
  });

  it("お子さまを追加できる", async () => {
    mocks.createChild.mockResolvedValue({ ...hana, id: "c3", name: "ゆい" });
    const { onChanged } = setup();

    fireEvent.change(screen.getByLabelText("追加するお子さまの名前"), { target: { value: "ゆい" } });
    fireEvent.click(screen.getByRole("button", { name: "＋追加" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mocks.createChild).toHaveBeenCalledWith("ゆい");
  });

  it("追加の欄で誕生日も入れると、追加と同時に保存する(#544)", async () => {
    const created = { ...sota, id: "c3", name: "ゆい", birth_date: null };
    mocks.createChild.mockResolvedValue(created);
    mocks.saveChildProfile.mockResolvedValue(undefined);
    const { onChanged } = setup();

    fireEvent.change(screen.getByLabelText("追加するお子さまの名前"), { target: { value: "ゆい" } });
    fireEvent.change(screen.getByLabelText("追加するお子さまの誕生日(任意)"), { target: { value: "2022-04-01" } });
    fireEvent.click(screen.getByRole("button", { name: "＋追加" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mocks.saveChildProfile).toHaveBeenCalledWith(created, { name: "ゆい", nickname: "", photo: undefined, birthDate: "2022-04-01" }, "2026-12-04");
    expect((screen.getByLabelText("追加するお子さまの誕生日(任意)") as HTMLInputElement).value).toBe("");
  });

  it("追加の欄の誕生日が未来なら、登録せずに伝える(#544)", async () => {
    const { onError } = setup();
    fireEvent.change(screen.getByLabelText("追加するお子さまの名前"), { target: { value: "ゆい" } });
    fireEvent.change(screen.getByLabelText("追加するお子さまの誕生日(任意)"), { target: { value: "2027-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: "＋追加" }));
    expect(onError).toHaveBeenCalledWith("誕生日に未来の日付は入れられません");
    expect(mocks.createChild).not.toHaveBeenCalled();
  });
});
