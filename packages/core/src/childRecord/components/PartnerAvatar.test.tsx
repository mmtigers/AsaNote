// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PartnerAvatar } from "./PartnerAvatar";

describe("PartnerAvatar", () => {
  afterEach(cleanup);

  it("呼び名があれば、呼び名の先頭1文字と呼び名の読み上げ名を出す(#545)", () => {
    render(<PartnerAvatar email="hanako@example.com" name="ママ" />);
    const badge = screen.getByLabelText("ママの記録");
    expect(badge.textContent).toBe("マ");
  });

  it("呼び名が無ければ、メールアドレスの先頭1文字を出す", () => {
    render(<PartnerAvatar email="hanako@example.com" />);
    expect(screen.getByLabelText("hanako@example.comの記録").textContent).toBe("H");
  });

  it("空白だけの呼び名は、無いものとして扱う", () => {
    render(<PartnerAvatar email="hanako@example.com" name="  " />);
    expect(screen.getByLabelText("hanako@example.comの記録").textContent).toBe("H");
  });

  it("どちらも無ければ「?」を出す", () => {
    render(<PartnerAvatar email={null} />);
    expect(screen.getByLabelText("パートナーの記録").textContent).toBe("?");
  });
});
