import type { Child } from "@note/core/family/types/group";
import { ageAt } from "@/lib/age";
import type { AgePerson } from "@/lib/dreams";

// 年齢の「誰か」に選べる人を組み立てる(docs/SPEC.md §5)。
// 子どもは誕生日を登録している子だけ、利用者は生まれ年を入れた人だけ。

export interface MemberSettings {
  userId: string;
  displayName: string | null;
  birthYear: number | null;
}

/** 利用者の名前。呼び名が無ければ、本人なら「自分」、ほかの人なら「家族」。 */
export function memberName(member: Pick<MemberSettings, "userId" | "displayName">, me: string): string {
  return member.displayName?.trim() || (member.userId === me ? "自分" : "家族");
}

/** 利用者の id → 呼び名(呼び名を入れた人だけ)。「自分」のラベルの表示に使う。 */
export function displayNames(members: readonly MemberSettings[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of members) {
    const name = m.displayName?.trim();
    if (name) map.set(m.userId, name);
  }
  return map;
}

/** today は "YYYY-MM-DD"。並びは、子ども(登録順)→ 自分 → 家族のほかの人。 */
export function buildAgePeople(
  children: readonly Pick<Child, "id" | "name" | "nickname" | "birth_date">[],
  members: readonly MemberSettings[],
  me: string,
  today: string,
): AgePerson[] {
  const currentYear = Number(today.slice(0, 4));
  const kids: AgePerson[] = [];
  for (const c of children) {
    if (!c.birth_date) continue;
    const age = ageAt(c.birth_date, today);
    kids.push({
      kind: "child",
      id: c.id,
      name: c.nickname?.trim() || c.name,
      birthYear: Number(c.birth_date.slice(0, 4)),
      currentAge: age?.years ?? 0,
    });
  }
  const adults: AgePerson[] = members
    .filter((m): m is MemberSettings & { birthYear: number } => m.birthYear !== null)
    .sort((a, b) => Number(b.userId === me) - Number(a.userId === me))
    .map((m) => ({
      kind: "user",
      id: m.userId,
      name: memberName(m, me),
      birthYear: m.birthYear,
      currentAge: Math.max(0, currentYear - m.birthYear),
    }));
  return [...kids, ...adults];
}
