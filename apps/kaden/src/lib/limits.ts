// サーバー(supabase/schema.sql の CHECK)が受け付ける値の範囲。画面の入力欄の min/max・保存の前の確かめ・
// 書き出した記録の読み込み(state.ts の parseStateChecked)で、ここの値を使う(#482)。
// **schema.sql の CHECK を変えたら、ここも同じ値にする**(limits.test.ts が一致を確かめる)。

export interface DateRange {
  /** YYYY-MM-DD */
  min: string;
  /** YYYY-MM-DD */
  max: string;
}

/** できごとの日付(kaden_events.date)。 */
export const EVENT_DATE: DateRange = { min: "2000-01-01", max: "2100-12-31" };
/** 保証の期限(kaden_events.warranty_until)。 */
export const WARRANTY_DATE: DateRange = { min: "2000-01-01", max: "2200-12-31" };
/** 家電がうちに来た年(kaden_appliances.year)。 */
export const APPLIANCE_YEAR = { min: 1900, max: 2200 } as const;
/** 金額(円。kaden_events.amount)。 */
export const AMOUNT = { min: 0, max: 9999999 } as const;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 暦にある日付の「YYYY-MM-DD」か(2023-02-30 などはサーバーが受け付けない)。 */
export function isRealDate(v: string): boolean {
  const m = DATE_RE.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/** 暦にある日付で、範囲の中か(「YYYY-MM-DD」は文字の順と日付の順が同じ)。 */
export function inDateRange(v: string, range: DateRange): boolean {
  return isRealDate(v) && v >= range.min && v <= range.max;
}

function jpDate(v: string): string {
  const [y, m, d] = v.split("-").map(Number);
  return `${y}年${m}月${d}日`;
}

/** 「2000年1月1日〜2100年12月31日」(知らせの文言に使う)。 */
export function rangeLabel(range: DateRange): string {
  return `${jpDate(range.min)}〜${jpDate(range.max)}`;
}
