import { describe, expect, it } from "vitest";
import { buildHandoffCodeUrl, buildHandoffUrl, HANDOFF_EXCLUDED, parseHandoff, parseHandoffCode } from "./sessionHandoff";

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

  it("引き継ぎのコード(新しい形)を組み立てて読める。古い形とは混ざらない", () => {
    const code = "Ab_-".repeat(11);
    const url = buildHandoffCodeUrl("https://example.com/path?x=1#old", code);
    expect(url).toBe(`https://example.com/path?x=1#handoff-code=${code}`);
    const hash = url.slice(url.indexOf("#"));
    expect(parseHandoffCode(hash)).toBe(code);
    expect(parseHandoff(hash)).toBeNull();
    expect(parseHandoffCode(buildHandoffUrl("https://example.com/", tokens).slice(20))).toBeNull();
  });

  it("壊れた・短すぎるコードは null", () => {
    expect(parseHandoffCode("")).toBeNull();
    expect(parseHandoffCode("#handoff-code=")).toBeNull();
    expect(parseHandoffCode("#handoff-code=short")).toBeNull();
    expect(parseHandoffCode(`#handoff-code=${"x".repeat(40)}!`)).toBeNull();
  });

  it("おやノートは対象外", () => {
    expect(HANDOFF_EXCLUDED).toContain("oya");
  });
});
