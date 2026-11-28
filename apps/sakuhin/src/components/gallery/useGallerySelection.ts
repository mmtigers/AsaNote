"use client";

import type { ChildProfile } from "@/lib/db/childProfiles";
import { setSelectedChildId, useSelectedChildId } from "@/lib/selectedChild";

/** いま開いている子ども(端末に覚えた子どもが今もいればその子、いなければ最初の子)。 */
export function useSelectedProfile(profiles: ChildProfile[]) {
  const storedId = useSelectedChildId();
  const selected = profiles.find((p) => p.id === storedId) ?? profiles[0] ?? null;
  return { selected, select: setSelectedChildId };
}
