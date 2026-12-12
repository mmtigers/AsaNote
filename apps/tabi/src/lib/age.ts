// 子どもの年齢の表示(設定の「お子さま」用)。ほかのノートの age.ts(ageAt・formatAge)と同じ決まり。
function parse(date: string): { y: number; m: number; d: number } {
  const [y, m, d] = date.split("-").map(Number);
  return { y: y ?? 0, m: m ?? 0, d: d ?? 0 };
}

/** 誕生日から見た、ある日の満年齢。ある日が誕生日より前なら null。 */
export function ageAt(birthDate: string, date: string): number | null {
  const b = parse(birthDate);
  const t = parse(date);
  let months = (t.y - b.y) * 12 + (t.m - b.m);
  if (t.d < b.d) months -= 1;
  return months < 0 ? null : Math.floor(months / 12);
}

/** 「5歳」。誕生日が無い・ある日が誕生日より前なら空文字。 */
export function formatAge(birthDate: string | null | undefined, date: string): string {
  if (!birthDate) return "";
  const age = ageAt(birthDate, date);
  return age == null ? "" : `${age}歳`;
}
