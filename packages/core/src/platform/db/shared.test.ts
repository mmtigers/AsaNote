import { describe, expect, it } from "vitest";
import type { Child, Group, GroupInvite, GroupMemberProfile } from "../../family/types/group";
import { sharedDb, type SharedRow } from "./shared";

// 共通表の型(#363)。ここは主に「型検査で見つかる」ことの確認で、`@ts-expect-error` が外れる(=型が緩んだ)と tsc が失敗する。
// 共通表の列を改名・削除して `npm run db:types` で shared.types.ts を作り直すと、core の db/ の型検査が落ちる。
describe("共通表の型", () => {
  it("存在しない列・共通表でない表は、型検査で弾かれる", () => {
    const ok = () => sharedDb().from("children").insert({ name: "a", created_by: "u" });
    // @ts-expect-error 存在しない列
    const badColumn = () => sharedDb().from("children").insert({ name: "a", created_by: "u", no_such_column: 1 });
    // @ts-expect-error 必須の列(name)が無い
    const missing = () => sharedDb().from("children").insert({ created_by: "u" });
    // @ts-expect-error あさノートの表は core の共通表ではない
    const notShared = () => sharedDb().from("records");
    // @ts-expect-error 共通でない関数
    const notSharedFn = () => sharedDb().rpc("cleanup_old_logs");
    expect([ok, badColumn, missing, notShared, notSharedFn]).toHaveLength(5);
  });

  it("画面の型(Group・Child など)は、共通表の Row から作られている", () => {
    const group: Group = { id: "g", name: null, created_by: "u", created_at: "t" } as SharedRow<"groups">;
    const invite: GroupInvite = {} as SharedRow<"group_invites">;
    const child: Child = { id: "c", name: "n", created_by: "u", created_at: "t" };
    const member: GroupMemberProfile = { user_id: "u", email: null, joined_at: "t" };
    expect([group, invite, child, member]).toHaveLength(4);
  });
});
