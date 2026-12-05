import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), replace: vi.fn() }));
vi.mock("@/lib/db/dreams", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/dreams")>()),
  createDream: mocks.create,
  updateDream: mocks.update,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace, push: vi.fn(), back: vi.fn() }) }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));

import { DreamForm, FLY_AWAY_MS, inflateScale } from "./DreamForm";
import type { DreamInput } from "@/lib/db/dreams";
import { loadDreamDraft } from "@/lib/dreamDraft";
import { UNDECIDED, type AgePerson } from "@/lib/dreams";

const EMPTY: DreamInput = { title: "", memo: "", label: "family", when: UNDECIDED, color: null, emoji: null };
const momo: AgePerson = { kind: "child", id: "c1", name: "もも", birthYear: 2020, currentAge: 6 };
const me: AgePerson = { kind: "user", id: "u1", name: "自分", birthYear: 1983, currentAge: 43 };

function renderNew(people: AgePerson[] = []) {
  return render(<DreamForm mode="new" initial={EMPTY} me="u1" people={people} currentYear={2026} />);
}

function title() {
  return screen.getByLabelText(/やりたいこと/) as HTMLInputElement;
}

beforeEach(() => {
  mocks.create.mockReset();
  mocks.update.mockReset();
  mocks.replace.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("inflateScale", () => {
  it("書くほどふくらみ、上限で止まる", () => {
    expect(inflateScale("", "")).toBe(0.75);
    expect(inflateScale("ハワイ", "")).toBeGreaterThan(0.75);
    expect(inflateScale("あ".repeat(100), "あ".repeat(2000))).toBe(1.3);
  });
});

describe("DreamForm(足す)", () => {
  it("タイトルだけで足せる。保存できたら風船が飛んでいき、一覧へ戻る", async () => {
    vi.useFakeTimers();
    mocks.create.mockResolvedValue(undefined);
    renderNew();
    const button = screen.getByRole("button", { name: "🎈 空へ放つ" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(title(), { target: { value: "ディズニーランドに行く" } });
    expect(loadDreamDraft("u1", "new")?.form.title).toBe("ディズニーランドに行く");

    await act(async () => {
      fireEvent.click(button);
    });
    const [id, input] = mocks.create.mock.calls[0]!;
    expect(typeof id).toBe("string");
    // 絵を選ばなければ、書いた言葉から選んだ最初の候補。
    expect(input).toEqual({ ...EMPTY, title: "ディズニーランドに行く", emoji: "🏰" });
    expect(screen.getByText("空へ放ちました!")).toBeTruthy();
    expect(loadDreamDraft("u1", "new")).toBeNull();
    expect(mocks.replace).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(FLY_AWAY_MS);
    });
    expect(mocks.replace).toHaveBeenCalledWith("/");
  });

  it("保存に失敗したら飛ばさず、入力を残したまま知らせる。下書きも残る", async () => {
    mocks.create.mockRejectedValue(new Error("通信できません"));
    renderNew();
    fireEvent.change(title(), { target: { value: "ハワイ" } });
    fireEvent.click(screen.getByRole("button", { name: "🎈 空へ放つ" }));
    expect((await screen.findByRole("alert")).textContent).toContain("通信できません");
    expect(title().value).toBe("ハワイ");
    expect(screen.queryByText("空へ放ちました!")).toBeNull();
    expect(loadDreamDraft("u1", "new")?.form.title).toBe("ハワイ");
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("再試行しても同じ id で送る(二重に足さない)", async () => {
    mocks.create.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(undefined);
    renderNew();
    fireEvent.change(title(), { target: { value: "ハワイ" } });
    fireEvent.click(screen.getByRole("button", { name: "🎈 空へ放つ" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "🎈 空へ放つ" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2));
    expect(mocks.create.mock.calls[0]![0]).toBe(mocks.create.mock.calls[1]![0]);
  });

  it("閉じても入力が残り、次に開くと続きから書ける。「最初からにする」で消せる", () => {
    const first = renderNew();
    fireEvent.change(title(), { target: { value: "温泉旅行" } });
    fireEvent.change(screen.getByLabelText(/メモ/), { target: { value: "祖父母と" } });
    first.unmount();

    renderNew();
    expect(title().value).toBe("温泉旅行");
    expect(screen.getByText("前に入力していた途中の内容を出しています")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "最初からにする" }));
    expect(title().value).toBe("");
    expect(loadDreamDraft("u1", "new")).toBeNull();
  });

  it("年齢を選べる人がいなければ、年齢の種類を出さない", () => {
    renderNew();
    expect(screen.queryByRole("button", { name: "年齢" })).toBeNull();
    expect(screen.getByText(/設定でお子さまの誕生日か、自分の生まれ年を入れてください/)).toBeTruthy();
  });

  it("年齢: 誰かと年齢(今の年齢の次から)を選ぶと、目安の年を出す", async () => {
    mocks.create.mockResolvedValue(undefined);
    renderNew([momo, me]);
    fireEvent.change(title(), { target: { value: "ディズニー" } });
    fireEvent.click(screen.getByRole("button", { name: "年齢" }));
    const age = screen.getByLabelText("年齢") as HTMLSelectElement;
    expect(age.value).toBe("7");
    fireEvent.change(age, { target: { value: "8" } });
    expect(screen.getByText(/→ 2028年ごろ/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("誰が"), { target: { value: "user:u1" } });
    // 自分は今年43歳なので、8歳は選べない。いちばん近い44歳になる。
    expect((screen.getByLabelText("年齢") as HTMLSelectElement).value).toBe("44");
    expect(screen.getByText(/→ 2027年ごろ/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "🎈 空へ放つ" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0]![1].when).toEqual({ ...UNDECIDED, kind: "age", age: 44, userId: "u1", childId: null });
  });

  it("年は今年〜60年先から選ぶ。きっかけは文字で書く", () => {
    renderNew();
    fireEvent.click(screen.getByRole("button", { name: "年" }));
    const year = screen.getByLabelText("年") as HTMLSelectElement;
    expect(year.value).toBe("2026");
    expect(year.options[year.options.length - 1]!.value).toBe("2086");
    fireEvent.click(screen.getByRole("button", { name: "きっかけ" }));
    expect(screen.getByLabelText("きっかけ")).toBeTruthy();
  });

  it("色と絵を選べる。ほかの絵文字も入れられる", async () => {
    mocks.create.mockResolvedValue(undefined);
    renderNew();
    fireEvent.change(title(), { target: { value: "ハワイ" } });
    fireEvent.click(screen.getByRole("button", { name: "夫婦" }));
    fireEvent.click(screen.getByRole("button", { name: "緑" }));
    expect(screen.getByRole("button", { name: "緑" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "ほかの絵…" }));
    fireEvent.change(screen.getByPlaceholderText("絵文字を1つ入れる"), { target: { value: "🦄" } });
    fireEvent.click(screen.getByRole("button", { name: "🎈 空へ放つ" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0]![1]).toEqual(expect.objectContaining({ label: "couple", color: "green", emoji: "🦄" }));
  });
});

describe("DreamForm(直す)", () => {
  const initial: DreamInput = { ...EMPTY, title: "ハワイ", emoji: "🌺", when: { ...UNDECIDED, kind: "year", year: 2030 } };

  it("「保存」で直し、風船は飛ばさずに詳細へ戻る", async () => {
    mocks.update.mockResolvedValue(undefined);
    render(<DreamForm mode="edit" dreamId="d1" initial={initial} me="u1" people={[]} currentYear={2026} />);
    expect((screen.getByLabelText("年") as HTMLSelectElement).value).toBe("2030");
    fireEvent.change(title(), { target: { value: "ハワイに家族旅行" } });
    expect(loadDreamDraft("u1", "d1")?.form.title).toBe("ハワイに家族旅行");
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/item?id=d1"));
    expect(mocks.update).toHaveBeenCalledWith("d1", { ...initial, title: "ハワイに家族旅行" });
    expect(screen.queryByText("空へ放ちました!")).toBeNull();
    expect(loadDreamDraft("u1", "d1")).toBeNull();
  });
});
