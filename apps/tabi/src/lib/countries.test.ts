import { describe, expect, it } from "vitest";
import { COUNTRIES, countryName, flag } from "./countries";

describe("countries", () => {
  it("国旗は2文字から作る", () => {
    expect(flag("JP")).toBe("🇯🇵");
    expect(flag("US")).toBe("🇺🇸");
    expect(flag("x")).toBe("🏳️");
  });
  it("国名。日本と、リストにない国", () => {
    expect(countryName("JP")).toBe("日本");
    expect(countryName("KR")).toBe("韓国");
    expect(countryName("ZZ")).toBe("ZZ");
  });
  it("コードは重ならない", () => {
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(COUNTRIES.length);
  });
});
