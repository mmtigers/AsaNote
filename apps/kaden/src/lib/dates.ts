// 日付は端末のローカル時刻の「YYYY-MM-DD」で扱う。時差で日付がずれないよう、Date は正午に寄せる。

const pad = (n: number) => String(n).padStart(2, "0");

export function ds(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function noon(d: Date): Date {
  const x = new Date(d);
  x.setHours(12, 0, 0, 0);
  return x;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function fromDs(s: string): Date {
  const [y = 1970, m = 1, d = 1] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

/** a から b までの日数(b が後なら正)。 */
export function daysBetween(a: string, b: string): number {
  return Math.round((fromDs(b).getTime() - fromDs(a).getTime()) / 864e5);
}

const WD = ["日", "月", "火", "水", "木", "金", "土"];

export function dayLabel(d: Date): string {
  return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`;
}

/** "2026-12-04" → "12月4日" */
export function mdLabel(s: string): string {
  return `${Number(s.slice(5, 7))}月${Number(s.slice(8, 10))}日`;
}
