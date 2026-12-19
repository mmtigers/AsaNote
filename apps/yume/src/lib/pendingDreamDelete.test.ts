import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const remove = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("@/lib/db/dreams", () => ({ deleteDream: remove }));

import { handOffDreamDelete, takeDreamDeleteHandoff } from "./pendingDreamDelete";

beforeEach(() => {
  vi.useFakeTimers();
  remove.mockClear();
});
afterEach(() => {
  takeDreamDeleteHandoff();
  vi.useRealTimers();
});

describe("ゆめの削除の受け渡し(#517)", () => {
  it("一覧が受け取ったら、ここでは消さない", () => {
    handOffDreamDelete({ id: "d1", title: "海", me: "u" });
    expect(takeDreamDeleteHandoff()?.id).toBe("d1");
    vi.advanceTimersByTime(10_000);
    expect(remove).not.toHaveBeenCalled();
    expect(takeDreamDeleteHandoff()).toBeNull();
  });

  it("一覧が受け取らなければ、少し待って確定する", () => {
    handOffDreamDelete({ id: "d1", title: "海", me: "u" });
    vi.advanceTimersByTime(3000);
    expect(remove).toHaveBeenCalledWith("d1");
  });
});
