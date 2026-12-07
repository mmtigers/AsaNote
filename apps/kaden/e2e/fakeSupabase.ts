import type { Page, Route } from "@playwright/test";

// E2E 用の小さな偽の Supabase(docs/SPEC.md §9.3)。CI のビルドは接続先が https://placeholder.supabase.co なので、
// そこへの通信を横取りして、kaden_ 表を覚えておく(本物の権限は supabase/tests/rls.test.sql で確かめる)。
// - ログイン: supabase-js が読む端末の保存場所(sb-placeholder-auth-token)に、期限の遠いセッションを置く。
// - REST(PostgREST): select(列の指定は無視して全部の列を返す)・eq・order・limit・insert・update・delete だけ。

export const USER_ID = "11111111-1111-4111-8111-111111111111";
const STORAGE_KEY = "sb-placeholder-auth-token";

type Row = Record<string, unknown>;

export class FakeSupabase {
  tables = new Map<string, Row[]>();
  requests: { method: string; table: string }[] = [];

  rows(table: string): Row[] {
    let t = this.tables.get(table);
    if (!t) {
      t = [];
      this.tables.set(table, t);
    }
    return t;
  }

  async install(page: Page, { signedIn = true } = {}) {
    if (signedIn) {
      const session = {
        access_token: "fake-access-token",
        refresh_token: "fake-refresh-token",
        token_type: "bearer",
        expires_in: 3600 * 24 * 365,
        expires_at: Math.floor(Date.now() / 1000) + 3600 * 24 * 365,
        user: { id: USER_ID, aud: "authenticated", role: "authenticated", email: "mom@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
      };
      await page.addInitScript(
        ([key, value]) => {
          if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, value);
        },
        [STORAGE_KEY, JSON.stringify(session)] as const,
      );
    }
    await page.route("https://placeholder.supabase.co/**", (route) => this.handle(route));
  }

  private async handle(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname.startsWith("/auth/v1/")) return json(200, {});
    const m = url.pathname.match(/^\/rest\/v1\/(?:rpc\/)?([a-z_]+)$/);
    if (!m) return json(404, { message: "not found" });
    const table = m[1]!;
    if (!table.startsWith("kaden_")) return route.fulfill({ status: 201, body: "" }); // client_errors など
    const method = req.method();
    this.requests.push({ method, table });
    const rows = this.rows(table);
    const filters = [...url.searchParams.entries()].filter(([k, v]) => !["select", "order", "limit", "columns", "on_conflict"].includes(k) && v.startsWith("eq."));
    const hit = (r: Row) => filters.every(([k, v]) => String(r[k]) === v.slice(3));

    if (method === "GET") {
      let out = rows.filter(hit);
      for (const order of url.searchParams.getAll("order").reverse()) {
        const [col = "", dir] = order.split(".");
        out = [...out].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (dir === "desc" ? -1 : 1));
      }
      const limit = url.searchParams.get("limit");
      if (limit) out = out.slice(0, Number(limit));
      return json(200, out);
    }
    if (method === "POST") {
      const body = req.postDataJSON() as Row | Row[];
      const now = new Date().toISOString();
      for (const r of Array.isArray(body) ? body : [body]) rows.push({ created_at: now, ...defaults(table), ...r });
      return route.fulfill({ status: 201, body: "" });
    }
    if (method === "PATCH") {
      const values = req.postDataJSON() as Row;
      for (const r of rows) if (hit(r)) Object.assign(r, values);
      return route.fulfill({ status: 204, body: "" });
    }
    if (method === "DELETE") {
      const keep = rows.filter((r) => !hit(r));
      const removed = rows.filter(hit);
      this.tables.set(table, keep);
      // 外部キーの on delete cascade の代わり(家・家電を消したら、下の行も消す)
      if (table === "kaden_homes") for (const r of removed) this.cascade("home_id", r.id);
      if (table === "kaden_appliances") for (const r of removed) this.cascade("appliance_id", r.id);
      return route.fulfill({ status: 204, body: "" });
    }
    return json(405, {});
  }

  private cascade(col: string, id: unknown) {
    for (const [name, rows] of this.tables) this.tables.set(name, rows.filter((r) => r[col] !== id));
  }
}

function defaults(table: string): Row {
  if (table === "kaden_homes") return { family: 4, wage: 1100, created_by: USER_ID };
  if (table === "kaden_appliances") return { usage: "normal", status: "active", since: null };
  if (table === "kaden_reports") return { tk: null, created_by: USER_ID };
  if (table === "kaden_incidents") return { pick: null };
  return {};
}
