import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy, buildSecurityHeaders } from "./csp";

const directive = (policy: string, name: string) =>
  policy
    .split("; ")
    .find((d) => d.startsWith(`${name} `))
    ?.slice(name.length + 1)
    .split(" ");

describe("buildContentSecurityPolicy", () => {
  const policy = buildContentSecurityPolicy({ supabaseUrl: "https://abc.supabase.co/rest/v1/" });

  it("Supabase の接続先と画像の読み込み先を、パスを落とした origin で許可する", () => {
    expect(directive(policy, "connect-src")).toEqual(["'self'", "https://abc.supabase.co"]);
    expect(directive(policy, "img-src")).toContain("https://abc.supabase.co");
  });

  it("接続先は自分と Supabase だけ(他のサイトへ情報を送れない)", () => {
    expect(directive(policy, "connect-src")).not.toContain("*");
    expect(directive(policy, "default-src")).toEqual(["'self'"]);
  });

  it("フレーム埋め込み・<object>・<base> の差し替え・外部へのフォーム送信を禁止する", () => {
    expect(directive(policy, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(policy, "object-src")).toEqual(["'none'"]);
    expect(directive(policy, "base-uri")).toEqual(["'self'"]);
    expect(directive(policy, "form-action")).toEqual(["'self'"]);
  });

  it("スクリプトは自分のオリジンとインラインだけ。本番では unsafe-eval を許可しない", () => {
    expect(directive(policy, "script-src")).toEqual(["'self'", "'unsafe-inline'"]);
  });

  it("開発時だけ unsafe-eval を許可する", () => {
    const dev = buildContentSecurityPolicy({ isDev: true });
    expect(directive(dev, "script-src")).toContain("'unsafe-eval'");
  });

  it("Supabase の URL が未設定・不正でも、他の指定は崩れない", () => {
    for (const supabaseUrl of [undefined, "", "not a url"]) {
      const p = buildContentSecurityPolicy({ supabaseUrl });
      expect(directive(p, "connect-src")).toEqual(["'self'"]);
      expect(directive(p, "img-src")).toEqual(["'self'", "blob:", "data:"]);
    }
  });

  it("Google Fonts(CSS と実体)を許可する", () => {
    expect(directive(policy, "style-src")).toContain("https://fonts.googleapis.com");
    expect(directive(policy, "font-src")).toContain("https://fonts.gstatic.com");
  });
});

describe("buildSecurityHeaders(#366)", () => {
  it("CSP と、固定の4つのヘッダを、この順で返す(全アプリの next.config.ts が同じ値を返す)", () => {
    const headers = buildSecurityHeaders({ supabaseUrl: "https://abc.supabase.co" });
    expect(headers).toEqual([
      { key: "Content-Security-Policy", value: buildContentSecurityPolicy({ supabaseUrl: "https://abc.supabase.co" }) },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ]);
  });

  it("geolocation を渡したアプリだけ、自分のオリジンに位置情報を許可する", () => {
    const value = buildSecurityHeaders({ geolocation: true }).find((h) => h.key === "Permissions-Policy")?.value;
    expect(value).toBe("camera=(), microphone=(), geolocation=(self)");
  });

  it("開発のときだけ CSP に 'unsafe-eval' が入り、ほかのヘッダは変わらない", () => {
    const prod = buildSecurityHeaders({ isDev: false });
    const dev = buildSecurityHeaders({ isDev: true });
    expect(prod[0]?.value).not.toContain("'unsafe-eval'");
    expect(dev[0]?.value).toContain("'unsafe-eval'");
    expect(dev.slice(1)).toEqual(prod.slice(1));
  });
});
