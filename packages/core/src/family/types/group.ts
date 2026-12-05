import type { SharedDatabase, SharedRow } from "../../platform/db/shared";

// グループ・子どもは「共通表」で、あさノート・よるノート・さくひんノート・ゆめノートが同じ Supabase プロジェクトで共有する。
// 定義の正はルートの supabase/schema.sql。ここの型は、そこから生成した db/shared.types.ts の Row そのもの(#363。以前は手書き)。

// 記録を共有する単位(夫婦・家族を想定)。1ユーザーは同時に1グループのみ所属可能。
export type Group = SharedRow<"groups">;

// グループ設定画面でのメンバー表示用。auth.usersのemailはSECURITY DEFINER関数
// (get_group_members)経由でのみ取得できる。
// email は、メールを持たない利用者では null になりうる(DB 関数の戻り値の型からは分からないので、ここで明示する)。
type MemberRow = SharedDatabase["public"]["Functions"]["get_group_members"]["Returns"][number];
export type GroupMemberProfile = Omit<MemberRow, "email"> & { email: string | null };

export type GroupInvite = SharedRow<"group_invites">;

// 複数の子ども対応(#3)。groups同様、作成者+同じグループのメンバーが共有する。
// birth_date: 誕生日(YYYY-MM-DD。任意)。さくひんノートが年齢・学年に使う。
// nickname: 呼び名(任意)。avatar_path: 顔写真の置き場所(Storage の child-avatars 内のパス。表示用の URL は db/childAvatars の getChildAvatarUrls)。
// 後から足した列(birth_date・nickname・avatar_path)は任意にしてある(端末に残した古い一覧や、これらを使わないアプリの値でも通るように)。
type ChildRow = SharedRow<"children">;
type ChildOptionalColumn = "birth_date" | "nickname" | "avatar_path";
export type Child = Omit<ChildRow, ChildOptionalColumn> & Partial<Pick<ChildRow, ChildOptionalColumn>>;
