// PostgREST の一覧を、ページに分けて全件読む(#490。childRecord の fetchAllPages(#55)を、どのアプリの一覧にも使える形にしたもの)。
// PostgREST は1回に返す行数に上限(Supabase の max_rows。既定 1000)があり、超えた分は**誤りにならずに黙って欠ける**。
// 一覧を読むときは `select` をそのまま待たず、この関数を通す(docs/NEW_APP.md §4「一覧は全件読む関数を使う」)。

/** 1ページの行数。Supabase の max_rows(既定 1000)以下にする(上限より大きいと、上限で切れたページを最後のページと取り違える)。 */
export const LIST_PAGE_SIZE = 1000;

export interface ListOrder {
  column: string;
  ascending?: boolean;
}

/** ページに分けられるクエリ(supabase-js の `from(...).select(...)` と、その絞り込みのあと)。 */
export interface PagedQuery<T> {
  order(column: string, options?: { ascending?: boolean }): PagedQuery<T>;
  range(from: number, to: number): PromiseLike<{ data: T[] | null; error: unknown }>;
}

export interface FetchAllRowsOptions {
  /** 並び順(先の列ほど優先)。 */
  order?: readonly ListOrder[];
  /**
   * 並び順の最後に足す、一意な列(主キー)。既定は `id`。主キーが複数の列の表は、その列をすべて渡す。
   * 並び順が一意でないと、ページの境目で同じ行が2回出たり、行が抜けたりする。
   */
  unique?: string | readonly string[];
  pageSize?: number;
}

/**
 * 一覧を全件読む。`query` は、ページごとに新しいクエリを作る関数(supabase-js のクエリは1回しか送れない。引数はそのページの先頭の位置)。
 * 並び順はここで付ける(`order` のあとに `unique` の列)。どこかのページで失敗したら、その誤りを投げる(部分的な一覧は返さない)。
 *
 * ```ts
 * const rows = await fetchAllRows(() => supabase.from("gohan_logs").select("id, made_on"), {
 *   order: [{ column: "made_on" }, { column: "created_at" }],
 * });
 * ```
 */
export async function fetchAllRows<T>(query: (from: number) => PagedQuery<T>, options: FetchAllRowsOptions = {}): Promise<T[]> {
  const pageSize = options.pageSize ?? LIST_PAGE_SIZE;
  const order = [...(options.order ?? [])];
  const unique = typeof options.unique === "string" ? [options.unique] : (options.unique ?? ["id"]);
  for (const column of unique) {
    if (!order.some((o) => o.column === column)) order.push({ column, ascending: true });
  }
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    let q = query(from);
    for (const o of order) q = q.order(o.column, { ascending: o.ascending ?? true });
    const { data, error } = await q.range(from, from + pageSize - 1);
    if (error) throw error;
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}
