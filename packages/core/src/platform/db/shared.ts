import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseClient } from "../supabase/client";
import type { Database } from "./shared.types";

// core が触る「共通表」(ほかのアプリと共有する本番 DB の表)だけの型(#363)。
// shared.types.ts は、ルートの supabase/schema.sql(共通表の正)から `npm run db:types` で生成する(手で書き換えない)。
// 生成結果にはあさノートの表(records など)も入るので、core が触る表・関数だけに絞る。
// 共通表の列の改名・削除は、ここ(と、これを使う core の db/・clientErrors)の型検査で見つかる。
type Pub = Database["public"];
export type SharedTableName = "children" | "group_members" | "group_invites" | "groups" | "liaison_memos" | "liaison_memo_settings" | "client_errors" | "user_profiles";
export type SharedFunctionName = "create_group" | "redeem_group_invite" | "get_group_members";

export type SharedDatabase = {
  public: {
    Tables: Pick<Pub["Tables"], SharedTableName>;
    Views: Record<never, never>;
    Functions: Pick<Pub["Functions"], SharedFunctionName>;
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};

/** 共通表の1行(Row)の型。 */
export type SharedRow<T extends SharedTableName> = SharedDatabase["public"]["Tables"][T]["Row"];

/**
 * 共通表だけを型付けした Supabase クライアント。
 * 実体は、アプリが使う(型なしの)同じクライアントで、ここで型を付けるのは共通表だけを触るため。
 * アプリ固有の表を触る場合は、アプリ側の型(各アプリの database.types.ts)を使う。
 */
export function sharedDb(): SupabaseClient<SharedDatabase> {
  return getSupabaseClient() as unknown as SupabaseClient<SharedDatabase>;
}
