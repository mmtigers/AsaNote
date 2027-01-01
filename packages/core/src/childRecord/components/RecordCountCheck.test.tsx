import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecordCountCheck, recordCountMessage } from "./RecordCountCheck";

afterEach(cleanup);
const press = () => fireEvent.click(screen.getByRole("button", { name: "クラウドの記録とそろっているか確かめる" }));

describe("recordCountMessage", () => {
  it("件数が同じで、送れていないものが無いときだけ「そろっています」", () => {
    expect(recordCountMessage({ local: 3, cloud: 3, unsent: 0 })).toBe("この端末 3件・クラウド 3件。そろっています。");
    expect(recordCountMessage({ local: 3, cloud: 4, unsent: 0 })).toContain("そろっていません");
    // 件数が同じでも、直した内容や削除が残っていることがある。
    expect(recordCountMessage({ local: 3, cloud: 3, unsent: 1 })).toContain("まだ送れていない変更が1件あります");
  });
});

describe("RecordCountCheck", () => {
  it("押すまで数えない。押したら結果を出す", async () => {
    const check = vi.fn().mockResolvedValue({ local: 2, cloud: 2, unsent: 0 });
    render(<RecordCountCheck check={check} />);
    expect(check).not.toHaveBeenCalled();
    press();
    expect(await screen.findByText(/そろっています/)).toBeTruthy();
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("数えられなかったら、そろっているとは出さず、理由を出す", async () => {
    render(<RecordCountCheck check={() => Promise.reject(new TypeError("Failed to fetch"))} />);
    press();
    await vi.waitFor(() => expect(screen.getByRole("status").textContent).toContain("通信"));
    expect(screen.getByRole("status").textContent).not.toContain("そろって");
    press();
  });
});
