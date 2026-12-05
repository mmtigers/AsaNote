import { describe, expect, it } from "vitest";
import type { SharedRow } from "../../platform/db/shared";
import type { Child, Group, GroupInvite, GroupMemberProfile } from "./group";

// 画面の型は共通表の Row から作る(#363)。型が緩む・ずれると tsc が落ちる。platform は family に依存できないので、family 側に置く。
describe("画面の型(family)", () => {
  it("画面の型(Group・Child など)は、共通表の Row から作られている", () => {
    const group: Group = { id: "g", name: null, created_by: "u", created_at: "t" } as SharedRow<"groups">;
    const invite: GroupInvite = {} as SharedRow<"group_invites">;
    const child: Child = { id: "c", name: "n", created_by: "u", created_at: "t" };
    const member: GroupMemberProfile = { user_id: "u", email: null, joined_at: "t" };
    expect([group, invite, child, member]).toHaveLength(4);
  });
});
