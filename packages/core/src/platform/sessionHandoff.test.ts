import { afterEach, describe, expect, it } from "vitest";
import { buildHandoffCodeUrl, clearHandoffFromUrl, HANDOFF_EXCLUDED, parseHandoffCode } from "./sessionHandoff";

describe("sessionHandoff", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("引き継ぎのコードを組み立てて読める。元のURLの # は置き換える", () => {
    const code = "Ab_-".repeat(11);
    const url = buildHandoffCodeUrl("https://example.com/path?x=1#old", code);
    expect(url).toBe(`https://example.com/path?x=1#handoff-code=${code}`);
    expect(parseHandoffCode(url.slice(url.indexOf("#")))).toBe(code);
  });

  it("壊れた・短すぎるコード、古い形(#handoff=)は null", () => {
    expect(parseHandoffCode("")).toBeNull();
    expect(parseHandoffCode("#handoff-code=")).toBeNull();
    expect(parseHandoffCode("#handoff-code=short")).toBeNull();
    expect(parseHandoffCode(`#handoff-code=${"x".repeat(40)}!`)).toBeNull();
    expect(parseHandoffCode(`#handoff=${btoa(JSON.stringify({ a: "acc", r: "ref" }))}`)).toBeNull();
  });

  it("古い形も新しい形も、URL の # から消す(パスと query は残す)", () => {
    for (const hash of [`#handoff=${btoa(JSON.stringify({ a: "acc", r: "ref" }))}`, `#handoff-code=${"c".repeat(43)}`]) {
      window.history.replaceState(null, "", `/settings?x=1${hash}`);
      clearHandoffFromUrl();
      expect(window.location.hash).toBe("");
      expect(window.location.pathname + window.location.search).toBe("/settings?x=1");
    }
  });

  it("引き継ぎでない # は消さない", () => {
    window.history.replaceState(null, "", "/#section");
    clearHandoffFromUrl();
    expect(window.location.hash).toBe("#section");
  });

  it("おやノートは対象外", () => {
    expect(HANDOFF_EXCLUDED).toContain("oya");
  });
});
