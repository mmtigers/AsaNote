// テスト用の、メモリの中だけで動く Supabase クライアントのまね(PostgREST の表・Storage・ログイン中の人)。
// アプリのコードからは使わない(テストだけが import する)。
// 「途中で通信が切れる」を試せるように、表・操作ごとに1回だけ失敗させられる(書けたのに応答だけ失われる、も選べる)。

export type Row = Record<string, unknown>;

export interface FakeError {
  message: string;
  code?: string;
}

export interface TableRef {
  /** この表の列(複数の列の組でもよい)。 */
  column: string | string[];
  /** 参照先の表と列(column と同じ数)。 */
  table: string;
  to: string | string[];
  /** 参照先の行を消したとき: cascade は一緒に消す、restrict は消させない(Postgres の既定 no action と同じ)。 */
  onDelete: "cascade" | "restrict";
}

export interface TableSpec {
  /** 主キー(と一意制約)。重なると 23505 を返す。 */
  keys?: string[][];
  /** 入れるときの既定値(列 → 値を作る関数)。 */
  defaults?: Record<string, () => unknown>;
  refs?: TableRef[];
}

type Op = "insert" | "update" | "delete" | "select" | "upload" | "remove" | "rpc";

interface Failure {
  error: FakeError;
  /** true なら、書き込みは済ませてから失敗を返す(応答だけが失われた)。 */
  afterWrite: boolean;
}

export const NETWORK_ERROR: FakeError = { message: "TypeError: Failed to fetch" };

export interface FakeOptions {
  userId?: string;
  tables?: Record<string, TableSpec>;
  /** 1回に返す行数の上限(PostgREST の max_rows)。range を付けなくても、これを超えた分は黙って欠ける。 */
  maxRows?: number;
  /**
   * 並び順で同じ値の行(並び順が一意でない)の順を、問い合わせのたびに変える(Postgres は同じ値の行の順を保証しない)。
   * ページの境目で行が重なる・抜けることを試せる。
   */
  unstableTies?: boolean;
  /** DB の関数(rpc)の結果。無ければ { data: null, error: null }。 */
  rpc?: Record<string, (args: Row) => { data: unknown; error: FakeError | null }>;
}

export function createFakeSupabase(options: FakeOptions = {}) {
  const userId = options.userId ?? "me";
  const specs = options.tables ?? {};
  const tables = new Map<string, Row[]>();
  const files = new Map<string, Set<string>>();
  const failures = new Map<string, Failure[]>();
  const calls: { target: string; op: Op; detail?: unknown }[] = [];
  let selects = 0;

  const rowsOf = (table: string) => {
    let rows = tables.get(table);
    if (!rows) tables.set(table, (rows = []));
    return rows;
  };
  const filesOf = (bucket: string) => {
    let set = files.get(bucket);
    if (!set) files.set(bucket, (set = new Set()));
    return set;
  };

  const cols = (c: string | string[]) => (Array.isArray(c) ? c : [c]);
  /** 参照する行 child が、参照先の行 parent を指しているか。 */
  const points = (ref: TableRef, child: Row, parent: Row) => cols(ref.column).every((c, i) => child[c] === parent[cols(ref.to)[i]!]);

  const takeFailure = (target: string, op: Op): Failure | null => {
    const list = failures.get(`${target}:${op}`);
    return list?.shift() ?? null;
  };

  /** 消すときの外部キーの扱い。restrict に当たれば誤りを返す。 */
  function deleteRows(table: string, victims: Row[]): FakeError | null {
    for (const [childTable, spec] of Object.entries(specs)) {
      for (const ref of spec.refs ?? []) {
        if (ref.table !== table) continue;
        const children = rowsOf(childTable).filter((c) => victims.some((v) => points(ref, c, v)));
        if (children.length === 0) continue;
        if (ref.onDelete === "restrict") return { message: `update or delete on table "${table}" violates foreign key constraint`, code: "23503" };
        const err = deleteRows(childTable, children);
        if (err) return err;
      }
    }
    const rows = rowsOf(table);
    for (const v of victims) {
      const i = rows.indexOf(v);
      if (i >= 0) rows.splice(i, 1);
    }
    return null;
  }

  function checkKeys(table: string, candidates: Row[], ignore: Row[] = []): FakeError | null {
    const rows = rowsOf(table).filter((r) => !ignore.includes(r));
    for (const key of specs[table]?.keys ?? [["id"]]) {
      const seen = new Set(rows.map((r) => JSON.stringify(key.map((k) => r[k]))));
      for (const c of candidates) {
        if (key.some((k) => c[k] == null)) continue;
        const k = JSON.stringify(key.map((col) => c[col]));
        if (seen.has(k)) return { message: `duplicate key value violates unique constraint (${table})`, code: "23505" };
        seen.add(k);
      }
    }
    return null;
  }

  function checkRefs(table: string, candidates: Row[]): FakeError | null {
    for (const ref of specs[table]?.refs ?? []) {
      for (const c of candidates) {
        if (cols(ref.column).some((col) => c[col] == null)) continue;
        if (!rowsOf(ref.table).some((p) => points(ref, c, p))) {
          return { message: `insert or update on table "${table}" violates foreign key constraint`, code: "23503" };
        }
      }
    }
    return null;
  }

  function query(table: string) {
    let op: Op = "select";
    let payload: Row[] = [];
    let patch: Row = {};
    let wantRows = false;
    let single: "one" | "maybe" | null = null;
    const filters: ((r: Row) => boolean)[] = [];
    const orders: { column: string; ascending: boolean }[] = [];
    let range: [number, number] | null = null;
    let limit: number | null = null;

    const matches = () => rowsOf(table).filter((r) => filters.every((f) => f(r)));

    function run(): { data: unknown; error: FakeError | null; count?: number } {
      calls.push({ target: table, op, detail: op === "insert" ? payload : op === "update" ? patch : undefined });
      const failure = takeFailure(table, op);
      if (failure && !failure.afterWrite) return { data: null, error: failure.error };
      let data: Row[] = [];
      let error: FakeError | null = null;
      if (op === "insert") {
        const defaults = specs[table]?.defaults ?? {};
        const filled = payload.map((p) => {
          const row: Row = {};
          for (const [k, make] of Object.entries(defaults)) row[k] = make();
          return { ...row, ...p };
        });
        error = checkKeys(table, filled) ?? checkRefs(table, filled);
        if (!error) {
          rowsOf(table).push(...filled);
          data = filled;
        }
      } else if (op === "update") {
        const targets = matches();
        const after = targets.map((r) => ({ ...r, ...patch }));
        error = checkKeys(table, after, targets) ?? checkRefs(table, after);
        if (!error) {
          targets.forEach((r, i) => Object.assign(r, after[i]));
          data = targets;
        }
      } else if (op === "delete") {
        const targets = matches();
        error = deleteRows(table, targets);
        if (!error) data = targets;
      } else {
        data = matches().slice();
        if (options.unstableTies && data.length > 0) {
          const shift = (++selects * 7919) % data.length;
          data = [...data.slice(shift), ...data.slice(0, shift)];
        }
        for (const o of [...orders].reverse()) {
          data.sort((a, b) => {
            const x = a[o.column] as string | number;
            const y = b[o.column] as string | number;
            const c = x < y ? -1 : x > y ? 1 : 0;
            return o.ascending ? c : -c;
          });
        }
        const [from, to] = range ?? [0, Number.MAX_SAFE_INTEGER];
        const count = Math.min(to - from + 1, limit ?? Number.MAX_SAFE_INTEGER, options.maxRows ?? Number.MAX_SAFE_INTEGER);
        data = data.slice(from, from + count);
      }
      if (failure) return { data: null, error: failure.error };
      if (error) return { data: null, error };
      const copy = data.map((r) => ({ ...r }));
      if (single) {
        if (copy.length > 1 || (single === "one" && copy.length === 0)) return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" } };
        return { data: copy[0] ?? null, error: null };
      }
      return { data: op === "select" || wantRows ? copy : null, error: null };
    }

    const builder = {
      select(columns?: string) {
        void columns; // 列は絞らない(行をそのまま返す)。
        if (op !== "select") wantRows = true;
        return builder;
      },
      insert(rows: Row | Row[]) {
        op = "insert";
        payload = Array.isArray(rows) ? rows : [rows];
        return builder;
      },
      update(values: Row) {
        op = "update";
        patch = values;
        return builder;
      },
      delete() {
        op = "delete";
        return builder;
      },
      eq(column: string, value: unknown) {
        filters.push((r) => r[column] === value);
        return builder;
      },
      match(values: Row) {
        filters.push((r) => Object.entries(values).every(([k, v]) => r[k] === v));
        return builder;
      },
      neq(column: string, value: unknown) {
        filters.push((r) => r[column] !== value);
        return builder;
      },
      in(column: string, values: readonly unknown[]) {
        filters.push((r) => values.includes(r[column]));
        return builder;
      },
      is(column: string, value: null | boolean) {
        filters.push((r) => (r[column] ?? null) === value);
        return builder;
      },
      not(column: string, operator: "is" | "eq", value: unknown) {
        filters.push((r) => (operator === "is" ? (r[column] ?? null) !== value : r[column] !== value));
        return builder;
      },
      order(column: string, opts?: { ascending?: boolean }) {
        orders.push({ column, ascending: opts?.ascending ?? true });
        return builder;
      },
      range(from: number, to: number) {
        range = [from, to];
        return builder;
      },
      limit(count: number) {
        limit = count;
        return builder;
      },
      single() {
        single = "one";
        return builder;
      },
      maybeSingle() {
        single = "maybe";
        return builder;
      },
      then<T1 = ReturnType<typeof run>, T2 = never>(onFulfilled?: ((v: ReturnType<typeof run>) => T1 | PromiseLike<T1>) | null, onRejected?: ((e: unknown) => T2 | PromiseLike<T2>) | null) {
        return Promise.resolve().then(run).then(onFulfilled, onRejected);
      },
    };
    return builder;
  }

  const client = {
    from: (table: string) => query(table),
    rpc: async (name: string, args: Row = {}) => {
      calls.push({ target: name, op: "rpc", detail: args });
      return options.rpc?.[name]?.(args) ?? { data: null, error: null };
    },
    auth: {
      getUser: async () => ({ data: { user: { id: userId } }, error: null }),
    },
    storage: {
      from(bucket: string) {
        return {
          async upload(path: string, _body: unknown, opts?: { upsert?: boolean }) {
            calls.push({ target: bucket, op: "upload", detail: path });
            const failure = takeFailure(bucket, "upload");
            if (failure && !failure.afterWrite) return { data: null, error: failure.error };
            const set = filesOf(bucket);
            if (set.has(path) && !opts?.upsert) return { data: null, error: { message: "The resource already exists", statusCode: "409" } };
            set.add(path);
            if (failure) return { data: null, error: failure.error };
            return { data: { path }, error: null };
          },
          async remove(paths: string[]) {
            calls.push({ target: bucket, op: "remove", detail: paths });
            const failure = takeFailure(bucket, "remove");
            if (failure && !failure.afterWrite) return { data: null, error: failure.error };
            const set = filesOf(bucket);
            for (const p of paths) set.delete(p);
            if (failure) return { data: null, error: failure.error };
            return { data: paths.map((name) => ({ name })), error: null };
          },
        };
      },
    },
  };

  return {
    client,
    userId,
    /** 表の中身(テストで直接入れたり、確かめたりする)。 */
    rows: rowsOf,
    /** バケットの中のファイルのパス。 */
    files: filesOf,
    calls,
    /** 次の1回の操作を失敗させる。afterWrite なら、書き込んでから失敗を返す(応答だけが失われた)。 */
    failNext(target: string, op: Op, failure: { error?: FakeError; afterWrite?: boolean } = {}) {
      const key = `${target}:${op}`;
      const list = failures.get(key) ?? [];
      list.push({ error: failure.error ?? NETWORK_ERROR, afterWrite: failure.afterWrite ?? false });
      failures.set(key, list);
    },
  };
}

export type FakeSupabase = ReturnType<typeof createFakeSupabase>;
