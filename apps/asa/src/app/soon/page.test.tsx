// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import SoonPage from "./page";

afterEach(cleanup);

it("準備中の見出しと、今後機能が入ることを知らせる", () => {
  render(<SoonPage />);
  expect(screen.getByRole("heading", { name: "🔜 準備中" })).toBeTruthy();
  expect(screen.getByText(/今後新しい機能が入ります/)).toBeTruthy();
});
