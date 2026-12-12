import type { Page, Route } from "@playwright/test";

// E2E 用の小さな偽の Supabase(#404。かでんノートの e2e/fakeSupabase.ts と同じ方式)。
// CI のビルドは接続先が https://placeholder.supabase.co なので、そこへの通信を横取りして
// ie_ 表を覚えておく(本物の権限は supabase/tests/rls.test.sql で確かめる)。
// - ログイン: supabase-js が読む端末の保存場所(sb-placeholder-auth-token)に、期限の遠いセッションを置く。
// - REST(PostgREST): select(列の指定は無視して全部の列を返す。ie_items の入れ子 ie_checks / ie_memos は組み立てる)・
//   eq・order・insert・update・delete と、rpc ie_roll_year(年またぎの写し)だけ。

export const USER_ID = "11111111-1111-4111-8111-111111111111";
const STORAGE_KEY = "sb-placeholder-auth-token";

type Row = Record<string, unknown>;

export class FakeSupabase {
  tables = new Map<string, Row[]>();
  private seq = 0;

  rows(table: string): Row[] {
    let t = this.tables.get(table);
    if (!t) {
      t = [];
      this.tables.set(table, t);
    }
    return t;
  }

  async install(page: Page) {
    const session = {
      access_token: "e2e-access-token",
      refresh_token: "e2e-refresh-token",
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
    await page.route("https://placeholder.supabase.co/**", (route) => this.handle(route));
  }

  /** ie_roll_year の代わり: 今年の分が無い項目に、いちばん新しい年のチェックを未チェックで写す。 */
  private rollYear(year: number): number {
    const checks = this.rows("ie_checks");
    let copied = 0;
    for (const item of this.rows("ie_items")) {
      const mine = checks.filter((c) => c.item_id === item.id);
      if (mine.some((c) => c.year === year)) continue;
      const years = mine.map((c) => Number(c.year)).filter((y) => y < year);
      if (years.length === 0) continue;
      const latest = Math.max(...years);
      for (const c of mine.filter((c) => c.year === latest)) {
        checks.push({ id: this.newId(), item_id: item.id, year, text: c.text, sort: c.sort, done_on: null, done_by: null, created_at: new Date().toISOString() });
        copied += 1;
      }
    }
    return copied;
  }

  private newId(): string {
    this.seq += 1;
    return `22222222-2222-4222-8222-${String(this.seq).padStart(12, "0")}`;
  }

  private async handle(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname.startsWith("/auth/v1/")) return json(200, {});
    if (url.pathname === "/rest/v1/rpc/ie_roll_year") {
      const body = req.postDataJSON() as { p_year: number };
      return json(200, this.rollYear(body.p_year));
    }
    const m = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/);
    if (!m) return json(404, { message: "not found" });
    const table = m[1]!;
    if (!table.startsWith("ie_")) return route.fulfill({ status: 201, body: "" }); // client_errors など
    const method = req.method();
    const rows = this.rows(table);
    const filters = [...url.searchParams.entries()].filter(([k, v]) => !["select", "order", "limit", "columns", "on_conflict"].includes(k) && v.startsWith("eq."));
    const hit = (r: Row) => filters.every(([k, v]) => String(r[k]) === v.slice(3));
    const wantsRows = (req.headers()["prefer"] ?? "").includes("return=representation");

    if (method === "GET") {
      let out = rows.filter(hit);
      for (const order of url.searchParams.getAll("order").reverse()) {
        const [col = "", dir] = order.split(".");
        out = [...out].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (dir === "desc" ? -1 : 1));
      }
      if (table === "ie_items") {
        // loadItems の入れ子 select(ie_checks(...)・ie_memos(...))の形に組み立てる。
        out = out.map((item) => ({
          ...item,
          ie_checks: this.rows("ie_checks").filter((c) => c.item_id === item.id),
          ie_memos: this.rows("ie_memos")
            .filter((memo) => memo.item_id === item.id)
            .map((memo) => ({ year: memo.year, body: memo.body })),
        }));
      }
      // maybeSingle() は Accept: application/vnd.pgrst.object+json で来る。無ければ null。
      if ((req.headers()["accept"] ?? "").includes("vnd.pgrst.object")) return json(200, out[0] ?? null);
      return json(200, out);
    }
    if (method === "POST") {
      const body = req.postDataJSON() as Row | Row[];
      const now = new Date().toISOString();
      const inserted: Row[] = [];
      for (const r of Array.isArray(body) ? body : [body]) {
        const row = { id: this.newId(), created_at: now, updated_at: now, ...defaults(table), ...r };
        rows.push(row);
        inserted.push(row);
      }
      return wantsRows ? json(201, inserted) : route.fulfill({ status: 201, body: "" });
    }
    if (method === "PATCH") {
      const values = req.postDataJSON() as Row;
      const updated: Row[] = [];
      for (const r of rows) {
        if (hit(r)) {
          Object.assign(r, values);
          updated.push(r);
        }
      }
      return wantsRows ? json(200, updated) : route.fulfill({ status: 204, body: "" });
    }
    if (method === "DELETE") {
      const removed = rows.filter(hit);
      this.tables.set(
        table,
        rows.filter((r) => !hit(r)),
      );
      // 外部キーの on delete cascade の代わり(項目を消したら、チェック・メモも消す)
      if (table === "ie_items") {
        for (const r of removed) {
          for (const child of ["ie_checks", "ie_memos"]) this.tables.set(child, this.rows(child).filter((c) => c.item_id !== r.id));
        }
      }
      return route.fulfill({ status: 204, body: "" });
    }
    return json(405, {});
  }
}

function defaults(table: string): Row {
  if (table === "ie_items") return { created_by: USER_ID };
  if (table === "ie_checks") return { done_on: null, done_by: null };
  if (table === "ie_memos") return { updated_by: USER_ID };
  return {};
}
