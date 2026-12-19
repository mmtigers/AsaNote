// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TagChips, TAG_MAX_LENGTH } from "./TagChips";

afterEach(cleanup);

function setup() {
  const onAdd = vi.fn();
  const onToggle = vi.fn();
  render(
    <>
      <TagChips options={["TV", "読書"]} selected={[]} onToggle={onToggle} onAdd={onAdd} />
      <button type="button">ほかの項目</button>
    </>
  );
  fireEvent.click(screen.getByRole("button", { name: "＋追加" }));
  const input = screen.getByLabelText("タグ名") as HTMLInputElement;
  return { onAdd, onToggle, input };
}

describe("TagChips の自由入力(#565)", () => {
  it("「追加」を押さずに入力欄から離れても、入力したタグを確定する", () => {
    const { onAdd, input } = setup();
    fireEvent.change(input, { target: { value: " 公園 " } });
    fireEvent.blur(input);
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith("公園");
    expect(screen.queryByLabelText("タグ名")).toBeNull();
  });

  it("「追加」を押したとき(先に入力欄から離れる)も、同じタグを2回は足さない", () => {
    const { onAdd, input } = setup();
    fireEvent.change(input, { target: { value: "公園" } });
    const addButton = screen.getByRole("button", { name: "追加" });
    fireEvent.blur(input);
    fireEvent.click(addButton);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it("Enter で確定し、そのあとの blur ではもう足さない", () => {
    const { onAdd, input } = setup();
    fireEvent.change(input, { target: { value: "公園" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.blur(input);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it("日本語入力の変換確定の Enter では確定しない", () => {
    const { onAdd, input } = setup();
    fireEvent.change(input, { target: { value: "こうえん" } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getByLabelText("タグ名")).toBeTruthy();
  });

  it("空のまま離れたら何も足さない", () => {
    const { onAdd, input } = setup();
    fireEvent.blur(input);
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("入力欄の下に上限の文字数を出し、入力欄とつなぐ", () => {
    const { input } = setup();
    expect(input.maxLength).toBe(TAG_MAX_LENGTH);
    const hint = document.getElementById(input.getAttribute("aria-describedby") ?? "");
    expect(hint?.textContent).toBe(`${TAG_MAX_LENGTH}文字まで。長い内容はメモ欄へ`);
  });
});
