"use client";

import { listSharedDisplayNames } from "../db/profiles";
import type { GroupMemberProfile } from "../types/group";
import { useMemberDisplayNames } from "./useMemberDisplayNames";

/**
 * 家族のメンバーの呼び名(共通表 user_profiles。#545)。あさ・よるのタイムライン・傾向で、既読・コメント・記録の印に使う。
 * 自分のほかにメンバーがいるときだけ読み、メンバーが入れ替わったら読み直す。読めないときは undefined(メールで出す)。
 */
export function useSharedDisplayNames(members: GroupMemberProfile[] | null | undefined): ReadonlyMap<string, string> | undefined {
  const key = members && members.length > 1 ? members.map((m) => m.user_id).join(",") : null;
  return useMemberDisplayNames(listSharedDisplayNames, key);
}
