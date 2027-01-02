import type { Page, Route } from "@playwright/test";

// E2E 用の小さな偽の Supabase(いえノート・かでんノートの e2e/fakeSupabase.ts と同じ方式)。
// CI のビルドは接続先が https://placeholder.supabase.co なので、そこへの通信を横取りして、表の行を覚えておく
// (本物の権限は supabase/tests/rls.test.sql で確かめる)。
// - ログイン: supabase-js が読む端末の保存場所(sb-placeholder-auth-token)に、期限の遠いセッションを置く。
// - REST(PostgREST): select(列の指定は無視して全部の列を返す)・eq / neq / gt / gte / lt / lte / in / is の絞り込み・order・
//   insert(upsert を含む)・update・delete だけ。範囲(offset・limit)は無視して全部返す(テストの行は少ない)。
//   gohan_ 以外の表(家族・お子さまなどの共通表)は、読むと空、書くと受け取るだけ。
// - rpc は、テストが rpc() で決めた答えを返す(決めていなければ null)。
// - 表の既定値(列の default)・入れ子の select(親の行に子の表を付ける)・消したときの連鎖は、new のときに渡す。

export const USER_ID = "11111111-1111-4111-8111-111111111111";
const USER = { id: USER_ID, aud: "authenticated", role: "authenticated", email: "mom@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const STORAGE_KEY = "sb-placeholder-auth-token";
const PREFIX = "gohan_";

type Row = Record<string, unknown>;

/** 子の表(key が親の id を指す)。 */
interface Child {
  table: string;
  key: string;
}

export interface FakeOptions {
  /** insert で足りない列の既定値(表ごと)。 */
  defaults?: Record<string, Row>;
  /** 読むときに付ける入れ子の表(親の表ごと)。消したときも一緒に消す(外部キーの on delete cascade の代わり)。 */
  children?: Record<string, Child[]>;
}

export class FakeSupabase {
  tables = new Map<string, Row[]>();
  private rpcs = new Map<string, (body: Row) => unknown>();
  private seq = 0;

  constructor(private options: FakeOptions = {}) {}

  rows(table: string): Row[] {
    let t = this.tables.get(table);
    if (!t) {
      t = [];
      this.tables.set(table, t);
    }
    return t;
  }

  /** rpc の答えを決める。 */
  rpc(name: string, handler: (body: Row) => unknown) {
    this.rpcs.set(name, handler);
  }

  async install(page: Page, { signedIn = true } = {}) {
    if (signedIn) {
      const session = {
        access_token: "e2e-access-token",
        refresh_token: "e2e-refresh-token",
        token_type: "bearer",
        expires_in: 3600 * 24 * 365,
        expires_at: Math.floor(Date.now() / 1000) + 3600 * 24 * 365,
        user: USER,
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

  newId(): string {
    this.seq += 1;
    return `22222222-2222-4222-8222-${String(this.seq).padStart(12, "0")}`;
  }

  private cascade(table: string, removed: Row[]) {
    for (const c of this.options.children?.[table] ?? []) {
      const ids = new Set(removed.map((r) => r.id));
      const gone = this.rows(c.table).filter((x) => ids.has(x[c.key]));
      this.tables.set(
        c.table,
        this.rows(c.table).filter((x) => !ids.has(x[c.key])),
      );
      this.cascade(c.table, gone);
    }
  }

  private async handle(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname === "/auth/v1/user") return json(200, USER);
    if (url.pathname.startsWith("/auth/v1/")) return json(200, {});
    const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z0-9_]+)$/);
    if (rpc) {
      const handler = this.rpcs.get(rpc[1]!);
      return json(200, handler ? handler((req.postDataJSON() as Row | null) ?? {}) : null);
    }
    const m = url.pathname.match(/^\/rest\/v1\/([a-z0-9_]+)$/);
    if (!m) return json(404, { message: "not found" });
    const table = m[1]!;
    const method = req.method();
    const mine = table.startsWith(PREFIX);
    if (!mine && method !== "GET") return route.fulfill({ status: 201, body: "" }); // client_errors など
    const rows = this.rows(table);
    const hit = matcher(url.searchParams);
    const headers = req.headers();
    const prefer = headers["prefer"] ?? "";
    const wantsRows = prefer.includes("return=representation");
    const single = (headers["accept"] ?? "").includes("vnd.pgrst.object");
    const answer = (status: number, out: Row[]) => (single ? json(200, out[0] ?? null) : json(status, out));

    if (method === "GET" || method === "HEAD") {
      let out = rows.filter(hit);
      for (const order of url.searchParams.getAll("order").flatMap((o) => o.split(",")).reverse()) {
        const [col = "", dir] = order.split(".");
        out = [...out].sort((a, b) => compare(a[col], b[col]) * (dir === "desc" ? -1 : 1));
      }
      const kids = this.options.children?.[table] ?? [];
      if (kids.length > 0) out = out.map((r) => ({ ...r, ...Object.fromEntries(kids.map((c) => [c.table, this.rows(c.table).filter((x) => x[c.key] === r.id)])) }));
      return answer(200, out);
    }
    if (method === "POST") {
      const body = req.postDataJSON() as Row | Row[];
      const keys = (url.searchParams.get("on_conflict") ?? "id").split(",");
      const merge = prefer.includes("resolution=merge-duplicates");
      const now = new Date().toISOString();
      const written: Row[] = [];
      for (const r of Array.isArray(body) ? body : [body]) {
        const existing = merge ? rows.find((x) => keys.every((k) => r[k] !== undefined && String(x[k]) === String(r[k]))) : undefined;
        if (existing) {
          Object.assign(existing, r, { updated_at: now });
          written.push(existing);
          continue;
        }
        const row: Row = { id: this.newId(), created_at: now, updated_at: now, created_by: USER_ID, ...this.options.defaults?.[table], ...r };
        rows.push(row);
        written.push(row);
      }
      return wantsRows ? answer(201, written) : route.fulfill({ status: 201, body: "" });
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
      return wantsRows ? answer(200, updated) : route.fulfill({ status: 204, body: "" });
    }
    if (method === "DELETE") {
      const removed = rows.filter(hit);
      this.tables.set(
        table,
        rows.filter((r) => !hit(r)),
      );
      this.cascade(table, removed);
      return wantsRows ? answer(200, removed) : route.fulfill({ status: 204, body: "" });
    }
    return json(405, {});
  }
}

function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a) < String(b) ? -1 : 1;
}

/** PostgREST の絞り込み(eq / neq / gt / gte / lt / lte / in / is)だけを解釈する。大小は文字列で比べる(日付・時刻の列)。 */
function matcher(params: URLSearchParams): (r: Row) => boolean {
  const skip = new Set(["select", "order", "limit", "offset", "columns", "on_conflict"]);
  const tests: ((r: Row) => boolean)[] = [];
  for (const [key, value] of params.entries()) {
    if (skip.has(key)) continue;
    const dot = value.indexOf(".");
    const op = value.slice(0, dot);
    const arg = value.slice(dot + 1);
    if (op === "eq") tests.push((r) => String(r[key]) === arg);
    else if (op === "neq") tests.push((r) => String(r[key]) !== arg);
    else if (op === "gt") tests.push((r) => String(r[key]) > arg);
    else if (op === "gte") tests.push((r) => String(r[key]) >= arg);
    else if (op === "lt") tests.push((r) => String(r[key]) < arg);
    else if (op === "lte") tests.push((r) => String(r[key]) <= arg);
    else if (op === "is") tests.push((r) => (arg === "null" ? r[key] === null || r[key] === undefined : String(r[key]) === arg));
    else if (op === "in") {
      const list = arg.replace(/^\(|\)$/g, "").split(",").map((s) => s.replace(/^"|"$/g, ""));
      tests.push((r) => list.includes(String(r[key])));
    }
  }
  return (r) => tests.every((t) => t(r));
}
