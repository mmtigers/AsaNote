// 年齢の計算(docs/SPEC.md §5)。日付は "YYYY-MM-DD" の文字列で扱う(タイムゾーンの影響を受けないよう、Date には変換しない)。
// さくひんノートの src/lib/age.ts と同じ決まり。

interface YMD {
  y: number;
  m: number;
  d: number;
}

function parse(date: string): YMD {
  const [y, m, d] = date.split("-").map(Number);
  return { y: y ?? 0, m: m ?? 0, d: d ?? 0 };
}

/** 誕生日から見た、ある日の年齢(満年齢と、何か月か)。ある日が誕生日より前なら null。 */
export function ageAt(birthDate: string, date: string): { years: number; months: number } | null {
  const b = parse(birthDate);
  const t = parse(date);
  let months = (t.y - b.y) * 12 + (t.m - b.m);
  if (t.d < b.d) months -= 1;
  if (months < 0) return null;
  return { years: Math.floor(months / 12), months: months % 12 };
}

/** 「5歳」。誕生日が無い・ある日が誕生日より前なら空文字。 */
export function formatAge(birthDate: string | null | undefined, date: string): string {
  if (!birthDate) return "";
  const age = ageAt(birthDate, date);
  return age ? `${age.years}歳` : "";
}
