// 子どものいまの時期(docs/SPEC.md §6)。かざるノートの age.ts(fiscalYear・ageAt)と同じ決まり:
// その年度の4月1日時点の満年齢で決める(4月2日〜翌年4月1日生まれが同じ学年)。
import type { Stage } from "./types";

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

/** 年度(4月〜翌年3月)。2026-03-31 は 2025 年度。 */
export function fiscalYear(date: string): number {
  const { y, m } = parse(date);
  return m >= 4 ? y : y - 1;
}

/** 今日の年度の4月1日時点の満年齢。誕生日が無い・生まれる前なら null。 */
export function schoolAge(birthDate: string | null, today: string): number | null {
  return birthDate ? ageAt(birthDate, `${fiscalYear(today)}-04-01`) : null;
}

/** いまの時期。5歳以下=いつでも、6〜11=小学校、12〜14=中学校、15〜17=高校、18〜21=大学、22以上=社会人。誕生日なしは いつでも。 */
export function nowStage(birthDate: string | null, today: string): Stage {
  const a = schoolAge(birthDate, today);
  if (a == null || a <= 5) return "any";
  if (a <= 11) return "elem";
  if (a <= 14) return "jhs";
  if (a <= 17) return "hs";
  if (a <= 21) return "univ";
  return "adult";
}

/** 「小学1年生」など。誕生日なしは空文字。 */
export function gradeLabel(birthDate: string | null, today: string): string {
  const a = schoolAge(birthDate, today);
  if (a == null) return "";
  if (a <= 2) return `${a}歳児`;
  if (a <= 5) return ["年少", "年中", "年長"][a - 3] ?? "";
  if (a <= 11) return `小学${a - 5}年生`;
  if (a <= 14) return `中学${a - 11}年生`;
  if (a <= 17) return `高校${a - 14}年生`;
  if (a <= 21) return "大学生";
  return "社会人";
}

/** 「5歳」。誕生日が無い・ある日が誕生日より前なら空文字(設定の「お子さま」の表示用)。 */
export function formatAge(birthDate: string | null | undefined, date: string): string {
  if (!birthDate) return "";
  const age = ageAt(birthDate, date);
  return age == null ? "" : `${age}歳`;
}
