import { act } from "@testing-library/react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useToday } from "../useToday";
import { ClientOnly } from "./ClientOnly";

// ビルドした日と別の日に開いても、静的な HTML と端末の描画が食い違わないこと(React のエラー #418)。

function Today() {
  return <p>{useToday()}</p>;
}

let root: Root | undefined;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.useRealTimers();
});

/** buildDay に作った HTML を openDay に開き、React が直した食い違いと、描き終わった文字を返す。 */
function openLater(ui: React.ReactElement, buildDay: Date, openDay: Date) {
  vi.setSystemTime(buildDay);
  const html = renderToString(ui);
  const container = document.createElement("div");
  container.innerHTML = html;
  vi.setSystemTime(openDay);
  const errors: unknown[] = [];
  act(() => {
    root = hydrateRoot(container, ui, { onRecoverableError: (e) => errors.push(e) });
  });
  return { html, errors, text: container.textContent };
}

const buildDay = new Date(2026, 11, 30, 12);
const openDay = new Date(2027, 0, 8, 8);

describe("ClientOnly", () => {
  it("静的な HTML には fallback だけを出し、別の日に開いても食い違わず、開いた日を出す", () => {
    const { html, errors, text } = openLater(
      <ClientOnly fallback={<p>読み込み中</p>}>
        <Today />
      </ClientOnly>,
      buildDay,
      openDay
    );
    expect(html).toBe("<p>読み込み中</p>");
    expect(errors).toEqual([]);
    expect(text).toBe("2027-01-08");
  });

  it("包まないと食い違う(この検査が食い違いを見つけられることの確認)", () => {
    const { errors } = openLater(<Today />, buildDay, openDay);
    expect(errors).toHaveLength(1);
  });
});
