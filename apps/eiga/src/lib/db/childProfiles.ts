"use client";

import { getChildren } from "@note/core/family/db/children";
import type { Child } from "@note/core/family/types/group";

// お子さま(共通の children 表。ほかのノートと共通)の読み出しと表示名。名前・誕生日の登録・保存の画面は core の ChildProfilesSection。

export type ChildProfile = Child;

export function getChildProfiles(): Promise<ChildProfile[]> {
  return getChildren();
}

/** 画面に出す名前。ニックネームがあればそれ、なければ名前。 */
export function displayNameOf(profile: Pick<ChildProfile, "name" | "nickname">): string {
  return profile.nickname?.trim() || profile.name;
}
