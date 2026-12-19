import { describe, expect, it } from "vitest";
import { RECORDED_KIND_MAX_AGE_MS, setRecordedKind, takeRecordedKind } from "./flash";

describe("記録したお酒の種類の受け渡し", () => {
  it("渡した種類は、一度だけ取り出せる", () => {
    expect(takeRecordedKind()).toBeNull();
    setRecordedKind("wine", 1000);
    expect(takeRecordedKind(1000)).toBe("wine");
    expect(takeRecordedKind(1000)).toBeNull();
  });

  it("ほかの画面に戻って、あとで「好み」を開いたときは使わない(古いものは捨てる。#524)", () => {
    setRecordedKind("sake", 0);
    expect(takeRecordedKind(RECORDED_KIND_MAX_AGE_MS + 1)).toBeNull();
    expect(takeRecordedKind(RECORDED_KIND_MAX_AGE_MS + 2)).toBeNull();
  });
});
