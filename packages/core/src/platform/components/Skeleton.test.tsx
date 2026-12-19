import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Skeleton, SkeletonGroup, SkeletonList } from "./Skeleton";

afterEach(cleanup);

describe("Skeleton(#541)", () => {
  it("点滅は OS の「動きを減らす」設定でないときだけ(motion-safe)。枠そのものは読み上げない", () => {
    const { container } = render(<Skeleton className="h-4" />);
    const box = container.firstElementChild as HTMLElement;
    expect(box.className).toContain("motion-safe:animate-pulse");
    expect(box.className).not.toMatch(/(^|\s)animate-pulse/);
    expect(box.getAttribute("aria-hidden")).toBe("true");
  });

  it("SkeletonList は、読み込み中であることを読み上げに伝える(role=status・aria-busy・「読み込み中」)", () => {
    render(<SkeletonList rows={2} />);
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(status.textContent).toBe("読み込み中");
  });

  it("SkeletonGroup は、単独の Skeleton を並べる画面の外枠になる(指定した並べ方を使う)", () => {
    render(
      <SkeletonGroup className="grid grid-cols-3">
        <Skeleton />
      </SkeletonGroup>,
    );
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(status.className).toBe("grid grid-cols-3");
    expect(status.querySelector(".sr-only")?.textContent).toBe("読み込み中");
  });
});
