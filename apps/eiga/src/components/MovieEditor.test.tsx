import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KIDS } from "@/lib/fixtures";

vi.mock("@note/core/platform/clientErrors", () => ({ reportHandledError: vi.fn() }));
vi.mock("@/lib/EigaProvider", () => ({ useEiga: () => ({ data: { movies: [], watches: [], rank: [] }, children: KIDS, inGroup: true, userId: "u1", reload: vi.fn() }) }));
vi.mock("@/lib/UiProvider", () => ({ useUi: () => ({ open: vi.fn(), close: vi.fn() }) }));

import { ToastProvider } from "@note/core/platform/components/Toast";
import { MovieEditor } from "./MovieEditor";

afterEach(cleanup);

describe("MovieEditor のラベル(#612)", () => {
  it("題名・公開日・メモの入力欄にラベルが結び付き、ジャンルのチップは名前つきのまとまりになる", () => {
    render(<ToastProvider><MovieEditor movieId={null} /></ToastProvider>);
    expect((screen.getByLabelText("題名") as HTMLInputElement).placeholder).toBe("例 星を数える人");
    expect(screen.getByLabelText("公開日(映画館で観たいとき)").getAttribute("type")).toBe("date");
    expect(screen.getByLabelText("メモ").tagName).toBe("INPUT");
    expect(screen.getByRole("group", { name: "ジャンル(いくつでも)" })).toBeTruthy();
  });
});
