import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ checkLocalDb: vi.fn(), reportClientError: vi.fn() }));
vi.mock("@/lib/db/localDb", () => ({ checkLocalDb: mocks.checkLocalDb }));
vi.mock("@note/core/platform/clientErrors", () => ({ reportClientError: mocks.reportClientError }));

import { LocalDbNotice } from "./LocalDbNotice";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("LocalDbNotice(#523)", () => {
  it("使えるときは何も出さない", async () => {
    mocks.checkLocalDb.mockResolvedValue({ ok: true });
    render(<LocalDbNotice />);
    await Promise.resolve();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("対処を先に書き、例外名と原文は「詳細を見る」に畳み、閉じられる", async () => {
    mocks.checkLocalDb.mockResolvedValue({ ok: false, name: "UnknownError", message: "Internal error opening backing store" });
    render(<LocalDbNotice />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("シークレットモードでないか");
    const details = alert.querySelector("details");
    expect(details?.open).toBe(false);
    expect(details?.textContent).toContain("UnknownError: Internal error opening backing store");
    expect(mocks.reportClientError).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
