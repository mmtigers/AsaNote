// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LIAISON_SETTINGS, type LiaisonSettings } from "../liaisonMemo";
import { ToastProvider } from "../../platform/components/Toast";

const mocks = vi.hoisted(() => ({
  fetchLiaisonSettings: vi.fn(),
  saveLiaisonSettings: vi.fn(),
}));
vi.mock("../db/liaisonMemos", () => mocks);

import { LiaisonSection } from "./LiaisonSection";

const CHILD = { id: "c1", name: "ともや", created_by: "uA", created_at: "2026-01-01" };
const off: LiaisonSettings = { childId: "c1", ...DEFAULT_LIAISON_SETTINGS };

function renderSection(onEnabled = vi.fn(async () => {})) {
  render(<LiaisonSection childList={[CHILD]} currentUserId="uA" onError={() => {}} onEnabled={onEnabled} memoHref="/memo" />);
  return onEnabled;
}

describe("LiaisonSection", () => {
  beforeEach(() => {
    mocks.fetchLiaisonSettings.mockResolvedValue(new Map([["c1", off]]));
    mocks.saveLiaisonSettings.mockImplementation(async (s: LiaisonSettings) => ({
      ...s,
      consentedBy: s.enabled ? "uA" : null,
      consentedAt: s.enabled ? "2026-11-12T00:00:00Z" : null,
    }));
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("オンにする前に、AI に送る内容を示して同意を求める(やめれば保存しない)", async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("switch", { name: "連絡メモの下書き" }));
    const consent = screen.getByRole("dialog", { name: "AI に送る内容の確認" }).textContent ?? "";
    expect(consent).toContain("Anthropic");
    // 確認した API のデータの扱い(#295)。
    expect(consent).toContain("AI の学習には使われません");
    expect(consent).toContain("30日以内に削除");
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(mocks.saveLiaisonSettings).not.toHaveBeenCalled();
  });

  it("同意するとオンで保存し、通知の準備をして、設定の項目と同意した人を出す", async () => {
    const onEnabled = renderSection();
    fireEvent.click(await screen.findByRole("switch", { name: "連絡メモの下書き" }));
    fireEvent.click(screen.getByRole("button", { name: "同意してオンにする" }));
    await waitFor(() => expect(mocks.saveLiaisonSettings).toHaveBeenCalledWith(expect.objectContaining({ enabled: true })));
    await waitFor(() => expect(onEnabled).toHaveBeenCalled());
    expect(await screen.findByText(/あなたが2026\/11\/12にオンにしました/)).toBeTruthy();
    expect((screen.getByLabelText("文字数(おうちでのご様子)") as HTMLSelectElement).value).toBe("80");
  });

  const enabledOn = { ...off, enabled: true, consentedBy: "uB", consentedAt: "2026-11-01T00:00:00Z" };
  function renderInToast() {
    return render(
      <ToastProvider>
        <LiaisonSection childList={[CHILD]} currentUserId="uA" onError={() => {}} onEnabled={async () => {}} memoHref="/memo" />
      </ToastProvider>
    );
  }

  it("選ぶ欄は、変えた瞬間に保存し、共通のトーストで知らせる(#548。「保存する」ボタンは無い)", async () => {
    mocks.fetchLiaisonSettings.mockResolvedValue(new Map([["c1", enabledOn]]));
    renderInToast();
    expect(await screen.findByText(/家族の方が/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "保存する" })).toBeNull();
    fireEvent.change(screen.getByLabelText("時刻"), { target: { value: "20" } });
    await waitFor(() => expect(mocks.saveLiaisonSettings).toHaveBeenCalledWith(expect.objectContaining({ hour: 20 })));
    expect(await screen.findByText("保存しました")).toBeTruthy();

    fireEvent.click(screen.getByRole("checkbox", { name: /メモ欄も使う/ }));
    await waitFor(() => expect(mocks.saveLiaisonSettings).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 20, includeMemo: false })));
  });

  it("オフも、押した瞬間に保存し、同じトーストで知らせる", async () => {
    mocks.fetchLiaisonSettings.mockResolvedValue(new Map([["c1", enabledOn]]));
    renderInToast();
    fireEvent.click(await screen.findByRole("switch", { name: "連絡メモの下書き" }));
    await waitFor(() => expect(mocks.saveLiaisonSettings).toHaveBeenCalledWith(expect.objectContaining({ enabled: false })));
    expect(await screen.findByText("オフにしました")).toBeTruthy();
  });

  it("文字の欄は、入力中は送らず、欄を離れたときに保存する", async () => {
    mocks.fetchLiaisonSettings.mockResolvedValue(new Map([["c1", enabledOn]]));
    renderInToast();
    const field = await screen.findByLabelText("宛先の呼び名");
    fireEvent.change(field, { target: { value: "〇〇先生" } });
    expect(mocks.saveLiaisonSettings).not.toHaveBeenCalled();
    fireEvent.blur(field);
    await waitFor(() => expect(mocks.saveLiaisonSettings).toHaveBeenCalledWith(expect.objectContaining({ recipientLabel: "〇〇先生" })));
    expect(mocks.saveLiaisonSettings).toHaveBeenCalledTimes(1);

    // 変えずに欄を離れただけなら送らない。
    fireEvent.blur(field);
    await waitFor(() => expect(screen.queryByRole("switch", { name: "連絡メモの下書き" })).toBeTruthy());
    expect(mocks.saveLiaisonSettings).toHaveBeenCalledTimes(1);
  });

  it("伏せたい名前を、改行・読点で区切って保存する(#299)", async () => {
    mocks.fetchLiaisonSettings.mockResolvedValue(new Map([["c1", { ...enabledOn, maskedNames: ["ともくん"] }]]));
    renderSection();
    const field = (await screen.findByLabelText("伏せたい名前")) as HTMLTextAreaElement;
    expect(field.value).toBe("ともくん");
    fireEvent.change(field, { target: { value: "ともくん\n田中、 佐藤\n\n田中" } });
    fireEvent.blur(field);
    await waitFor(() =>
      expect(mocks.saveLiaisonSettings).toHaveBeenCalledWith(expect.objectContaining({ maskedNames: ["ともくん", "田中", "佐藤"] }))
    );
  });

  it("欄を離れずに画面を移った(部品が外れた)ときも、入力を保存する", async () => {
    mocks.fetchLiaisonSettings.mockResolvedValue(new Map([["c1", enabledOn]]));
    const { unmount } = renderInToast();
    fireEvent.change(await screen.findByLabelText("書き方の見本1"), { target: { value: "いつもお世話になっております。" } });
    unmount();
    await waitFor(() =>
      expect(mocks.saveLiaisonSettings).toHaveBeenCalledWith(expect.objectContaining({ styleExamples: ["いつもお世話になっております。", "", ""] }))
    );
  });

  it("保存中に続けて変えても、古い結果で上書きせず、最後は全部の変更を送る", async () => {
    mocks.fetchLiaisonSettings.mockResolvedValue(new Map([["c1", enabledOn]]));
    let release!: () => void;
    mocks.saveLiaisonSettings.mockImplementationOnce(
      (s: LiaisonSettings) => new Promise((resolve) => (release = () => resolve({ ...s })))
    );
    renderInToast();
    fireEvent.change(await screen.findByLabelText("曜日"), { target: { value: "3" } });
    await waitFor(() => expect(mocks.saveLiaisonSettings).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText("時刻"), { target: { value: "21" } });
    release();
    await waitFor(() => expect(mocks.saveLiaisonSettings).toHaveBeenCalledTimes(2));
    expect(mocks.saveLiaisonSettings).toHaveBeenLastCalledWith(expect.objectContaining({ weekday: 3, hour: 21 }));
    expect((screen.getByLabelText("時刻") as HTMLSelectElement).value).toBe("21");
    expect((screen.getByLabelText("曜日") as HTMLSelectElement).value).toBe("3");
  });
});

describe("LiaisonSection(置き場所の違い)", () => {
  beforeEach(() => {
    mocks.fetchLiaisonSettings.mockResolvedValue(new Map([["c1", off]]));
    mocks.saveLiaisonSettings.mockImplementation(async (s: LiaisonSettings) => ({ ...s, consentedBy: "uA", consentedAt: "2026-11-12T00:00:00Z" }));
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("memoHref が無いとき(下書きの画面の中)は、画面へのリンクを出さない", async () => {
    render(<LiaisonSection childList={[CHILD]} currentUserId="uA" onError={() => {}} onEnabled={async () => {}} />);
    await screen.findByRole("switch", { name: "連絡メモの下書き" });
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("設定を保存したら、置かれた画面へ知らせる", async () => {
    const onSaved = vi.fn();
    render(<LiaisonSection childList={[CHILD]} currentUserId="uA" onError={() => {}} onEnabled={async () => {}} onSaved={onSaved} />);
    fireEvent.click(await screen.findByRole("switch", { name: "連絡メモの下書き" }));
    fireEvent.click(screen.getByRole("button", { name: "同意してオンにする" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ childId: "c1", enabled: true })));
  });
});
