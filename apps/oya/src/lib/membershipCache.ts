import { APP_ID } from "@/lib/appConfig";
import type { Member, Role } from "@/lib/db/family";

const ROLES: readonly string[] = ["parent", "admin", "viewer"];

// 前回読み込めた所属(家族の id と役割)を、この端末の localStorage に控える(#571)。
// 電波の弱い場所で所属を読み込めなかったとき、前回「親」だった端末なら記録の画面を開けるようにするためだけに使う。
// 画面の出し分けは表示のためだけで、保存のときの権限の検証は、これまでどおりサーバー(RLS と DB の関数)が行う。
// 家族に属していないと分かったとき・ログアウトしたときは消す(共有の端末で、次の人に残さない)。

export interface LastMembership {
  userId: string;
  familyId: string;
  role: Role;
}

export const LAST_MEMBERSHIP_KEY = `${APP_ID}:lastMembership`;

export function saveLastMembership(member: Pick<Member, "userId" | "familyId" | "role">): void {
  try {
    const value: LastMembership = { userId: member.userId, familyId: member.familyId, role: member.role };
    window.localStorage.setItem(LAST_MEMBERSHIP_KEY, JSON.stringify(value));
  } catch {
    // 控えられなくても、読み込めたときの画面はそのまま使える。
  }
}

/** その利用者の控え。別の人の控え・壊れた値は使わない。 */
export function loadLastMembership(userId: string): LastMembership | null {
  try {
    const raw = window.localStorage.getItem(LAST_MEMBERSHIP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastMembership> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (parsed.userId !== userId || typeof parsed.familyId !== "string" || !parsed.familyId) return null;
    if (typeof parsed.role !== "string" || !ROLES.includes(parsed.role)) return null;
    return { userId: parsed.userId, familyId: parsed.familyId, role: parsed.role as Role };
  } catch {
    return null;
  }
}

export function clearLastMembership(): void {
  try {
    window.localStorage.removeItem(LAST_MEMBERSHIP_KEY);
  } catch {
    // 何もしない。
  }
}
