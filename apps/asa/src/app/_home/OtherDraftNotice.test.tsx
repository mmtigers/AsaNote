import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OtherDraftNotice } from "./OtherDraftNotice";

afterEach(() => cleanup());

describe("OtherDraftNotice(#552)", () => {
  it("どの子・どの日の入力途中かを出し、入力を変えていなければ「そちらを開く」ですぐ開く", () => {
    const onOpen = vi.fn();
    render(<OtherDraftNotice message="はなさんの12月18日(木)の入力途中があります" isDirty={() => false} onOpen={onOpen} onDiscard={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toContain("はなさんの12月18日(木)の入力途中があります");
    fireEvent.click(screen.getByRole("button", { name: "そちらを開く" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("いまの記録の入力を変えていれば、開く前に確かめる", () => {
    const onOpen = vi.fn();
    render(<OtherDraftNotice message="入力途中があります" isDirty={() => true} onOpen={onOpen} onDiscard={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "そちらを開く" }));
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.getByText("いま開いている記録の、保存していない入力は消えます。")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "捨てる" }).at(-1)!);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("「捨てる」は確かめてから下書きを消す", () => {
    const onDiscard = vi.fn();
    render(<OtherDraftNotice message="入力途中があります" isDirty={() => false} onOpen={vi.fn()} onDiscard={onDiscard} />);
    fireEvent.click(screen.getByRole("button", { name: "捨てる" }));
    expect(onDiscard).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "捨てる" }).at(-1)!);
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });
});
