"use client";

import { useAuth } from "../../../platform/auth";
import { useChildAvatarUrls } from "../../db/childAvatars";
import type { ChildrenAdmin } from "../../group/useChildrenAdmin";
import { ChildAvatar } from "../ChildAvatar";
import { ChildPhotoField } from "../ChildPhotoField";
import { ConfirmDialog } from "../../../platform/components/ConfirmDialog";

// 「お子さま」セクションの表示専用コンポーネント(#62)。
// 状態と操作は useChildrenAdmin が持ち、ここは組み立てだけを行う。
export function ChildrenSection({ admin }: { admin: ChildrenAdmin }) {
  const { session } = useAuth();
  const myUserId = session?.user.id;
  const avatarUrls = useChildAvatarUrls(admin.children);
  const urlOf = (child: { avatar_path?: string | null }) => (child.avatar_path ? avatarUrls.get(child.avatar_path) : undefined);

  return (
    <>
      <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] p-4">
        <h2 className="text-sm font-semibold text-[var(--sub)]">お子さま</h2>
        <p className="text-xs text-[var(--sub)]">
          2人以上登録すると、記録・タイムライン・傾向で子どもごとに切り替えられるようになります。
          名前・ニックネーム・顔写真の変更は家族の誰でもできます。削除は、登録した人だけができます。
        </p>
        {admin.children.length > 0 && (
          <ul className="flex flex-col gap-2">
            {admin.children.map((child) => (
              <li key={child.id} className="rounded-xl bg-[var(--surface)] px-4 py-3 text-sm">
                {admin.editingId === child.id ? (
                  <div className="flex flex-col gap-3">
                    <ChildPhotoField name={admin.editingName} currentUrl={urlOf(child)} choice={admin.editingPhoto} onChange={admin.setEditingPhoto} />
                    <label className="flex flex-col gap-1 text-[13px] font-bold" htmlFor={`child-name-${child.id}`}>
                      お子さまの名前
                      <input
                        id={`child-name-${child.id}`}
                        value={admin.editingName}
                        onChange={(event) => admin.setEditingName(event.target.value)}
                        maxLength={50}
                        className="rounded-xl bg-[var(--surface-2)] px-3 py-2 text-base font-normal outline-none focus:ring-2 focus:ring-[var(--accent)]"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[13px] font-bold" htmlFor={`child-nickname-${child.id}`}>
                      <span>
                        ニックネーム<span className="ml-1.5 text-xs font-normal text-[var(--sub)]">任意。普段の呼び名</span>
                      </span>
                      <input
                        id={`child-nickname-${child.id}`}
                        value={admin.editingNickname}
                        onChange={(event) => admin.setEditingNickname(event.target.value)}
                        maxLength={30}
                        className="rounded-xl bg-[var(--surface-2)] px-3 py-2 text-base font-normal outline-none focus:ring-2 focus:ring-[var(--accent)]"
                      />
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void admin.saveName(child)}
                        disabled={admin.saving || !admin.editingName.trim()}
                        className="flex-none rounded-full bg-[var(--accent-strong)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] disabled:opacity-60"
                      >
                        {admin.saving ? "保存中..." : "保存"}
                      </button>
                      <button
                        type="button"
                        onClick={admin.cancelEdit}
                        className="flex-none rounded-full px-3 py-2 text-xs text-[var(--sub)]"
                      >
                        キャンセル
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <ChildAvatar name={child.nickname || child.name} url={urlOf(child)} size={36} />
                    <span className="min-w-0 flex-1">
                      {child.name}
                      {child.nickname && <span className="ml-1.5 text-xs text-[var(--sub)]">({child.nickname})</span>}
                    </span>
                    {/* 名前・ニックネーム・顔写真の変更は、同じグループのメンバーなら誰でもできる(RLS。かざるノートの SPEC §11 D10)。 */}
                    <button
                      type="button"
                      onClick={() => admin.startEdit(child)}
                      className="flex-none rounded-full px-3 py-1 text-xs text-[var(--sub)] underline underline-offset-2"
                    >
                      直す
                    </button>
                    {/* RLS 上、削除できるのは登録した人(created_by)だけ(#128)。
                        それ以外の人にボタンを出すと、押してもエラーになる。 */}
                    {child.created_by === myUserId && (
                      <button
                        type="button"
                        onClick={() => admin.requestDelete(child)}
                        className="flex-none rounded-full px-3 py-1 text-xs text-[var(--danger)] underline underline-offset-2"
                      >
                        削除
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-2.5 rounded-xl bg-[var(--surface)] p-3">
          <ChildPhotoField name={admin.nameInput} choice={admin.photoInput} onChange={admin.setPhotoInput} />
          <input
            aria-label="追加するお子さまの名前"
            value={admin.nameInput}
            onChange={(event) => admin.setNameInput(event.target.value)}
            placeholder="お子さまの名前"
            maxLength={50}
            className="rounded-xl bg-[var(--surface-2)] px-4 py-3 text-base outline-none placeholder:text-[var(--sub)] focus:ring-2 focus:ring-[var(--accent)]"
          />
          <input
            aria-label="追加するお子さまのニックネーム(任意)"
            value={admin.nicknameInput}
            onChange={(event) => admin.setNicknameInput(event.target.value)}
            placeholder="ニックネーム(任意)"
            maxLength={30}
            className="rounded-xl bg-[var(--surface-2)] px-4 py-3 text-base outline-none placeholder:text-[var(--sub)] focus:ring-2 focus:ring-[var(--accent)]"
          />
          <button
            type="button"
            onClick={() => void admin.add()}
            disabled={admin.adding || !admin.nameInput.trim()}
            className="self-end rounded-full bg-[var(--accent-strong)] px-4 py-3 text-sm font-semibold text-[var(--accent-ink)] focus:ring-2 focus:ring-[var(--accent)] disabled:opacity-60"
          >
            {admin.adding ? "追加中..." : "＋追加"}
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={admin.pendingDelete !== null}
        message={`${admin.pendingDelete?.name ?? ""}さんを削除しますか？これまでの記録は残りますが、お子さまの割り当ては外れます。`}
        confirmLabel="削除する"
        onConfirm={() => void admin.confirmDelete()}
        onCancel={admin.cancelDelete}
      />
    </>
  );
}
