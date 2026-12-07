import { describe, expect, it } from "vitest";
import { buildHandoffUrl, HANDOFF_EXCLUDED, parseHandoff } from "./sessionHandoff";

const tokens = { access_token: "a.b.c", refresh_token: "ref-日本語" };

describe("sessionHandoff", () => {
  it("組み立てたURLから、同じトークンを読める", () => {
    const url = buildHandoffUrl("https://example.com/path?x=1", tokens);
    expect(url.startsWith("https://example.com/path?x=1#handoff=")).toBe(true);
    expect(parseHandoff(url.slice(url.indexOf("#")))).toEqual(tokens);
  });

  it("元のURLに # があっても置き換える", () => {
    const url = buildHandoffUrl("https://example.com/#old", tokens);
    expect(url.match(/#/g)).toHaveLength(1);
  });

  it("無関係・壊れた # は null", () => {
    expect(parseHandoff("")).toBeNull();
    expect(parseHandoff("#access_token=x")).toBeNull();
    expect(parseHandoff("#handoff=!!!")).toBeNull();
    expect(parseHandoff("#handoff=e30")).toBeNull(); // {}
  });

  it("おやノートは対象外", () => {
    expect(HANDOFF_EXCLUDED).toContain("oya");
  });
});
