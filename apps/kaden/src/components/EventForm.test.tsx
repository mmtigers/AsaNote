import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startState, type KadenState } from "@/lib/state";
import { EventForm } from "./EventForm";
import { ShellContext, type ShellApi } from "./shellContext";

// サーバーが受け付けない日付は、保存の前に理由をつけて止め、入れた内容は残す(#482)。
const store = vi.hoisted(() => ({
  commitState: vi.fn<(fn: (s: KadenState) => KadenState) => Promise<{ ok: true } | { ok: false; message: string }>>(async () => ({ ok: true })),
  attachPhoto: vi.fn(),
  currentState: vi.fn(),
}));
vi.mock("@/lib/store", () => store);
vi.mock("./parts", () => ({ PhotoThumbs: () => null, today: () => new Date(2026, 11, 19, 12) }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function setup(kind: "bought" | "care" = "bought") {
  const state = startState({ surname: "山田", family: 4, picks: [{ key: "fridge", year: 2018 }] });
  const shell: ShellApi = { openEvent: vi.fn(), openEmpEdit: vi.fn(), openHire: vi.fn(), openHireForBought: vi.fn(), openStart: vi.fn(), close: vi.fn(), toast: vi.fn(), confetti: vi.fn() };
  const onDone = vi.fn();
  render(
    <ShellContext.Provider value={shell}>
      <EventForm state={state} emp={state.emps[0]!} kind={kind} onDone={onDone} />
    </ShellContext.Provider>,
  );
  return { shell, onDone };
}

const submit = () => fireEvent.click(screen.getByRole("button", { name: /を残す$/ }));

describe("EventForm の日付の範囲", () => {
  it("2000年より前の日付は、保存せずに理由を出し、入力を残す", () => {
    const { shell, onDone } = setup();
    fireEvent.change(screen.getByLabelText("日付"), { target: { value: "1999-04-01" } });
    fireEvent.change(screen.getByLabelText("メモ"), { target: { value: "古い冷蔵庫" } });
    submit();
    expect(shell.toast).toHaveBeenCalledWith("日付は2000年1月1日〜2100年12月31日の間で入れてください");
    expect(store.commitState).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    expect((screen.getByLabelText("メモ") as HTMLTextAreaElement).value).toBe("古い冷蔵庫");
  });

  it("2200年より後の保証の期限は、保存せずに理由を出す", () => {
    const { shell } = setup();
    fireEvent.change(screen.getByLabelText("保証の期限"), { target: { value: "2201-01-01" } });
    submit();
    expect(shell.toast).toHaveBeenCalledWith("保証の期限は2000年1月1日〜2200年12月31日の間で入れてください");
    expect(store.commitState).not.toHaveBeenCalled();
  });

  it("入力欄の min / max は、サーバーと同じ範囲", () => {
    setup();
    expect(screen.getByLabelText("日付").getAttribute("min")).toBe("2000-01-01");
    expect(screen.getByLabelText("保証の期限").getAttribute("min")).toBe("2000-01-01");
    expect(screen.getByLabelText("保証の期限").getAttribute("max")).toBe("2200-12-31");
  });

  it("範囲の中なら保存する", async () => {
    const { shell } = setup("care");
    fireEvent.change(screen.getByLabelText("日付"), { target: { value: "2000-01-01" } });
    submit();
    expect(store.commitState).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(shell.toast).toHaveBeenCalledWith("お手入れしたを残しました"));
  });
});

// 「〇〇を残しました」は、サーバーへの書き込みが終わってから出す。送れなかったら、入力を残して「もう一度送る」を出す(#588)。
describe("EventForm の保存の待ち方", () => {
  it("書き込みが終わるまで、完了の知らせを出さず、画面も移らない", async () => {
    let finish: (r: { ok: true }) => void = () => undefined;
    store.commitState.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    const { shell, onDone } = setup("care");
    submit();
    await vi.waitFor(() => expect(store.commitState).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "保存しています…" })).toHaveProperty("disabled", true);
    expect(shell.toast).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    finish({ ok: true });
    await vi.waitFor(() => expect(shell.toast).toHaveBeenCalledWith("お手入れしたを残しました"));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("送れなかったら、知らせを出さず、入力を残して理由と「もう一度送る」を出す。もう一度送ると、同じ id で保存する", async () => {
    store.commitState.mockResolvedValueOnce({ ok: false, message: "通信エラーが発生しました。" });
    const { shell, onDone } = setup("bought");
    fireEvent.change(screen.getByLabelText("メモ"), { target: { value: "5年保証つき" } });
    submit();
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", expect.stringContaining("通信エラーが発生しました。"));
    expect(shell.toast).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    expect((screen.getByLabelText("メモ") as HTMLTextAreaElement).value).toBe("5年保証つき");

    const state = startState({ surname: "山田", family: 4, picks: [{ key: "fridge", year: 2018 }] });
    const firstFn = store.commitState.mock.calls[0]![0];
    const firstId = firstFn(state).events.at(-1)!.id;

    fireEvent.click(screen.getByRole("button", { name: "もう一度送る" }));
    await vi.waitFor(() => expect(shell.toast).toHaveBeenCalledWith("買ったを残しました"));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
    const retryFn = store.commitState.mock.calls[1]![0];
    expect(retryFn(state).events.at(-1)!.id).toBe(firstId);
    // 前の送信が届いていた(読み直した状態にある)ときは、二重に足さない。
    const already = firstFn(state);
    expect(retryFn(already).events).toHaveLength(already.events.length);
  });
});
