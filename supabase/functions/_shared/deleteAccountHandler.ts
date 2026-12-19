// delete-account(退会: アカウントとデータの削除。#290)の本体。DB・Storage・Auth の操作を引数(store)で受け取るので、
// Vitest で「何をどの順で消すか・どこで止めるか」を確かめられる(deleteAccountHandler.test.ts)。
// index.ts は環境変数・ログインの確認と、本物のクライアントの組み立てだけを行う。
//
// 消す順(docs/mobile-app-considerations.md の「退会の検証結果」):
//   1. よるノートの写真の実体(Storage の evening-photos。パスは {user_id}/...)。evening_photos の行は
//      アカウントの削除で連鎖して消えるが、Storage の実体は残るため、先に消す。
//   2. お酒・えいが・たびの、家族の記録が付いているお酒・映画・場所の持ち主を家族へ移す(各アプリの *_handover_on_account_delete)。
//      移さないと、アカウントの削除の連鎖で家族の記録まで消える。家族の判定に所属を使うので、次の 3. より前に行う。
//   3. グループの所属(group_members)。transfer_children_on_group_leave が、退会者が作った子どもを
//      同じグループのパートナーへ引き継ぐ。アカウントの削除の連鎖に任せると、children の連鎖削除との順序
//      (外部キーのトリガーの作成順)に頼ることになるため、先に明示して消す。
//   4. かざるノートの作品の写真の実体(Storage の sakuhin-works)。消すのは、引き継ぎの後もまだ退会者が
//      所有している子ども(=次のアカウントの削除で連鎖して消える子ども)の作品の写真だけ。家族へ引き継がれた
//      子どもの作品と写真は、家族に残す(apps/sakuhin/docs/SPEC.md §11 D14)。作品の行は 9. の連鎖で消える。
//      あわせて、その子どもの顔写真(child-avatars)も消す。
//   5. ごはんノートの写真・スクショの実体(Storage の gohan-photos)。消すのは、引き継ぎの後もまだ退会者が所有している
//      レシピ(=次のアカウントの削除で連鎖して消えるレシピ)のスクショと記録の写真だけ。家族へ移ったレシピのものは残す
//      (apps/gohan/docs/SPEC.md §2)。
//   6. ゆめノートの写真の実体(Storage の yume-photos)。消すのは、引き継ぎの後もまだ退会者が所有しているゆめ(=次のアカウントの
//      削除で連鎖して消えるゆめ)の写真だけ。誰が足した写真かは問わない。家族へ引き継がれたゆめの写真は、家族に残す
//      (apps/yume/docs/SPEC.md §9.2)。
//   7. かでんノートのできごとの写真の実体(Storage の kaden-photos)。消すのは、引き継ぎの後もまだ退会者が所有している家
//      (=次のアカウントの削除で連鎖して消える家)の写真だけ。誰が足した写真かは問わない。家族へ移った家の写真は、家族に残す
//      (家族を抜けるときに家を残るメンバーへ移すトリガー kaden_transfer_homes_on_group_leave。apps/kaden/supabase/schema.sql。#484)。
//   8. お酒ノート(osake-labels)・たびノート(tabi-photos)の写真の実体。消すのは、退会者が付けた記録の写真(記録ごと連鎖して消える)だけ。
//      家族が付けた記録の写真は残す。
//   9. アカウント(auth.users)。記録・子ども(引き継がれなかったもの)・通知の設定・コメントなどは、
//      外部キーの on delete cascade で消える。グループ・招待コードの作成者などは null になる(#289)。
// 途中で失敗したら、その先は行わずにエラーを返す(もう一度押せば、続きからやり直せる。消したものは戻らない)。

// 誤って呼ばれても消さないよう、画面で入力してもらう文言をサーバーでも確かめる。
export const CONFIRM_PHRASE = "退会する";

export interface DeleteAccountStore {
  // その人の写真の Storage のパス。
  photoPaths(userId: string): Promise<string[]>;
  removePhotos(paths: string[]): Promise<void>;
  // 家族の記録が付いているお酒・映画・場所の持ち主を移す。関数がまだ無い DB(schema の反映前)では、何もしない(index.ts)。
  handoverFamilyRecords(userId: string): Promise<void>;
  leaveGroup(userId: string): Promise<void>;
  // かざるノート: 退会者がまだ所有している子どもの作品の写真の Storage のパス(本体とサムネイル)。
  // かざるノートの表がまだ無い DB(公開前)では、空にする(index.ts)。
  sakuhinPhotoPaths(userId: string): Promise<string[]>;
  removeSakuhinPhotos(paths: string[]): Promise<void>;
  // 子どもの顔写真(Storage の child-avatars)。leaveGroup の後も退会者が所有している子どもの分だけ(家族へ引き継がれた子どもの写真は残す)。
  childAvatarPaths(userId: string): Promise<string[]>;
  removeChildAvatars(paths: string[]): Promise<void>;
  // ごはんノート: 退会者がまだ所有しているレシピのスクショ・記録の写真(Storage の gohan-photos)。表がまだ無い DB では空にする。
  gohanPhotoPaths(userId: string): Promise<string[]>;
  removeGohanPhotos(paths: string[]): Promise<void>;
  // ゆめノート: 退会者がまだ所有しているゆめの写真(Storage の yume-photos)。感想の写真も含む。表がまだ無い DB では空にする。
  yumePhotoPaths(userId: string): Promise<string[]>;
  removeYumePhotos(paths: string[]): Promise<void>;
  // かでんノート: 退会者がまだ所有している家のできごとの写真(Storage の kaden-photos)。誰が足した写真かは問わない。表がまだ無い DB では空にする。
  kadenPhotoPaths(userId: string): Promise<string[]>;
  removeKadenPhotos(paths: string[]): Promise<void>;
  // お酒ノート・たびノート: 退会者が付けた記録の写真(Storage の osake-labels・tabi-photos)。表がまだ無い DB では空にする。
  osakePhotoPaths(userId: string): Promise<string[]>;
  removeOsakePhotos(paths: string[]): Promise<void>;
  tabiPhotoPaths(userId: string): Promise<string[]>;
  removeTabiPhotos(paths: string[]): Promise<void>;
  deleteUser(userId: string): Promise<void>;
}

export type DeleteAccountResult =
  | { ok: true }
  | { ok: false; code: "bad_request" | "failed"; message: string };

// Storage の削除は1回あたりの件数を抑える(大量の写真があっても、1回の要求が大きくなりすぎないように)。
export const PHOTO_BATCH = 100;

export async function runDeleteAccount(store: DeleteAccountStore, userId: string, confirm: unknown): Promise<DeleteAccountResult> {
  if (confirm !== CONFIRM_PHRASE) {
    return { ok: false, code: "bad_request", message: `確認のため「${CONFIRM_PHRASE}」と入力してください` };
  }

  let step = "photos";
  try {
    const paths = await store.photoPaths(userId);
    for (let i = 0; i < paths.length; i += PHOTO_BATCH) {
      await store.removePhotos(paths.slice(i, i + PHOTO_BATCH));
    }
    step = "handover";
    await store.handoverFamilyRecords(userId);
    step = "group";
    await store.leaveGroup(userId);
    step = "sakuhin-photos";
    const sakuhinPaths = await store.sakuhinPhotoPaths(userId);
    for (let i = 0; i < sakuhinPaths.length; i += PHOTO_BATCH) {
      await store.removeSakuhinPhotos(sakuhinPaths.slice(i, i + PHOTO_BATCH));
    }
    step = "child-avatars";
    const avatarPaths = await store.childAvatarPaths(userId);
    for (let i = 0; i < avatarPaths.length; i += PHOTO_BATCH) {
      await store.removeChildAvatars(avatarPaths.slice(i, i + PHOTO_BATCH));
    }
    step = "gohan-photos";
    const gohanPaths = await store.gohanPhotoPaths(userId);
    for (let i = 0; i < gohanPaths.length; i += PHOTO_BATCH) {
      await store.removeGohanPhotos(gohanPaths.slice(i, i + PHOTO_BATCH));
    }
    step = "yume-photos";
    const yumePaths = await store.yumePhotoPaths(userId);
    for (let i = 0; i < yumePaths.length; i += PHOTO_BATCH) {
      await store.removeYumePhotos(yumePaths.slice(i, i + PHOTO_BATCH));
    }
    step = "kaden-photos";
    const kadenPaths = await store.kadenPhotoPaths(userId);
    for (let i = 0; i < kadenPaths.length; i += PHOTO_BATCH) {
      await store.removeKadenPhotos(kadenPaths.slice(i, i + PHOTO_BATCH));
    }
    step = "osake-photos";
    const osakePaths = await store.osakePhotoPaths(userId);
    for (let i = 0; i < osakePaths.length; i += PHOTO_BATCH) {
      await store.removeOsakePhotos(osakePaths.slice(i, i + PHOTO_BATCH));
    }
    step = "tabi-photos";
    const tabiPaths = await store.tabiPhotoPaths(userId);
    for (let i = 0; i < tabiPaths.length; i += PHOTO_BATCH) {
      await store.removeTabiPhotos(tabiPaths.slice(i, i + PHOTO_BATCH));
    }
    step = "user";
    await store.deleteUser(userId);
    return { ok: true };
  } catch (error) {
    // ログに個人の情報は出さない(どの段階で失敗したかと、エラーの種類だけ)。
    console.error(`delete-account: ${step} の削除に失敗しました`, error instanceof Error ? error.name : typeof error);
    return { ok: false, code: "failed", message: "退会の処理に失敗しました。時間をおいてもう一度お試しください" };
  }
}
