import { describe, expect, it } from "vitest";
import { CLIENT_ERROR_APPS, clientErrorAppOf } from "./clientErrorApps";

describe("clientErrorAppOf", () => {
  it("APP_ID(<アプリ>-note)から、client_errors.app の値を求める(#485)", () => {
    expect(clientErrorAppOf("asa-note")).toBe("asa");
    expect(clientErrorAppOf("eiga-note")).toBe("eiga");
    expect(clientErrorAppOf("kaden-note")).toBe("kaden");
  });

  it("一覧のすべてのアプリで、APP_ID から元の値へ戻る", () => {
    for (const app of CLIENT_ERROR_APPS) {
      expect(clientErrorAppOf(`${app}-note`)).toBe(app);
    }
  });

  it("一覧に無いアプリの APP_ID は、型検査で落ちる", () => {
    // @ts-expect-error おやノートは client_errors を使わない(専用の DB に表が無い)ので、一覧に無い。
    clientErrorAppOf("oya-note");
    // @ts-expect-error 接尾辞の無い値は APP_ID ではない。
    clientErrorAppOf("eiga");
  });
});
