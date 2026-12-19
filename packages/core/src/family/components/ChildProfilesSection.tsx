"use client";

import { useState, type ReactNode } from "react";
import { ChildAvatar } from "./ChildAvatar";
import { ChildPhotoField, type ChildPhotoChoice } from "./ChildPhotoField";
import { ConfirmDialog } from "../../platform/components/ConfirmDialog";
import { useChildAvatarUrls } from "../db/childAvatars";
import { MAX_NICKNAME_LENGTH, createChild, deleteChild } from "../db/children";
import { runAction } from "../group/runAction";
import { toDateInputValue } from "../../platform/date";
import { formatAge } from "../age";
import { MAX_NAME_LENGTH, saveChildProfileForm, validateChildProfile, type ChildProfileInput } from "../db/childProfileForm";
import type { Child } from "../types/group";

type ChildProfile = Child;

// 「お子さま」の区画。名前・ニックネーム・顔写真・誕生日を、家族の誰でも直せる。
// 削除は登録した人だけ(RLS)。お子さまは、ほかのノートと共通(同じ children 表)。
// アプリごとに違うのは文言だけ(intro・birthdayHint・deleteNote)。館の名前のような追加の項目があるアプリ(かざるノート)は、これを使わず自前で持つ。
// あさノート・よるノートもこれを使う(#544。誕生日を見て直せるように)。追加の欄にも誕生日(任意)があり、追加と同時に保存する。
export function ChildProfilesSection({
  profiles,
  currentUserId,
  onChanged,
  onError,
  intro,
  birthdayHint,
  deleteNote,
}: {
  profiles: ChildProfile[];
  currentUserId: string;
  /** 追加・保存・削除のあとに呼ぶ(一覧を読み直す)。 */
  onChanged: () => Promise<void>;
  onError: (message: string | null) => void;
  /** 区画の説明(そのアプリでお子さまをどう使うか)。 */
  intro: ReactNode;
  /** 誕生日の欄の補足(「任意。〜」)。 */
  birthdayHint: string;
  /** 削除の確認の末尾(そのアプリの記録がどうなるか)。 */
  deleteNote: string;
}) {
  const today = toDateInputValue(new Date());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ChildProfileInput>({ name: "", nickname: "", photo: undefined, birthDate: "" });
  const [saving, setSaving] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [nicknameInput, setNicknameInput] = useState("");
  const [photoInput, setPhotoInput] = useState<ChildPhotoChoice>(undefined);
  const [birthDateInput, setBirthDateInput] = useState("");
  const avatarUrls = useChildAvatarUrls(profiles);
  const urlOf = (profile: ChildProfile) => (profile.avatar_path ? avatarUrls.get(profile.avatar_path) : undefined);
  const [adding, setAdding] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ChildProfile | null>(null);

  function startEdit(profile: ChildProfile) {
    onError(null);
    setEditingId(profile.id);
    setForm({
      name: profile.name,
      nickname: profile.nickname ?? "",
      photo: undefined,
      birthDate: profile.birth_date ?? "",
    });
  }

  async function save(profile: ChildProfile) {
    onError(null);
    setSaving(true);
    const result = await runAction(() => saveChildProfileForm(profile, form, today), "お子さまの保存に失敗しました", onError);
    if (result.ok) {
      await onChanged();
      setEditingId(null);
    }
    setSaving(false);
  }

  async function add() {
    onError(null);
    const input: ChildProfileInput = { name: nameInput, nickname: nicknameInput, photo: photoInput, birthDate: birthDateInput };
    // 誕生日などの誤りは、登録の前に伝える(登録してからでは、直すのに「直す」を開き直すことになる)。
    const problem = validateChildProfile(input, today);
    if (problem) {
      onError(problem);
      return;
    }
    setAdding(true);
    await runAction(
      async () => {
        const created = await createChild(nameInput);
        try {
          // ニックネーム・顔写真・誕生日は、登録のあとに保存する(失敗しても、お子さまの登録は済んでいる。「直す」からやり直せる)。
          if (nicknameInput.trim() || photoInput instanceof File || birthDateInput) {
            try {
              await saveChildProfileForm(created, { ...input, name: created.name }, today);
            } catch (e) {
              console.error(e);
              throw new Error("お子さまは登録しましたが、ニックネーム・顔写真・誕生日を保存できませんでした。「直す」からもう一度お試しください");
            }
          }
        } finally {
          // お子さまは登録できているので、入力欄は空に戻す(残すと、もう一度押して二重に登録してしまう)。
          setNameInput("");
          setNicknameInput("");
          setPhotoInput(undefined);
          setBirthDateInput("");
          await onChanged();
        }
      },
      "お子さまの追加に失敗しました",
      onError,
    );
    setAdding(false);
  }

  async function confirmDelete() {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    onError(null);
    const result = await runAction(() => deleteChild(target.id), "お子さまの削除に失敗しました", onError);
    if (result.ok) await onChanged();
  }

  return (
    <>
      <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] p-4">
        <h2 className="text-sm font-semibold text-[var(--sub)]">お子さま</h2>
        <p className="text-xs leading-relaxed text-[var(--sub)]">{intro}</p>

        {profiles.length > 0 && (
          <ul className="flex flex-col gap-2">
            {profiles.map((profile) => (
              <li key={profile.id} className="rounded-xl bg-[var(--surface)] px-4 py-3">
                {editingId === profile.id ? (
                  <div className="flex flex-col gap-3">
                    <ChildPhotoField name={form.name} currentUrl={urlOf(profile)} choice={form.photo} onChange={(photo) => setForm({ ...form, photo })} />
                    <label className="flex flex-col gap-1 text-[13px] font-bold">
                      名前
                      <input
                        value={form.name}
                        onChange={(event) => setForm({ ...form, name: event.target.value })}
                        maxLength={MAX_NAME_LENGTH}
                        className="rounded-xl bg-[var(--surface-2)] px-3 py-2 text-base font-normal"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[13px] font-bold">
                      ニックネーム<span className="text-xs font-normal text-[var(--sub)]">任意。普段の呼び名</span>
                      <input
                        value={form.nickname}
                        onChange={(event) => setForm({ ...form, nickname: event.target.value })}
                        maxLength={MAX_NICKNAME_LENGTH}
                        className="rounded-xl bg-[var(--surface-2)] px-3 py-2 text-base font-normal"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[13px] font-bold">
                      誕生日<span className="text-xs font-normal text-[var(--sub)]">{birthdayHint}</span>
                      <input
                        type="date"
                        value={form.birthDate}
                        max={today}
                        onChange={(event) => setForm({ ...form, birthDate: event.target.value })}
                        className="rounded-xl bg-[var(--surface-2)] px-3 py-2 text-base font-normal"
                      />
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void save(profile)}
                        disabled={saving || !form.name.trim()}
                        className="flex-1 rounded-full bg-[var(--accent-strong)] py-2.5 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-60"
                      >
                        {saving ? "保存中..." : "保存"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="flex-none rounded-full px-4 py-2.5 text-sm text-[var(--sub)]"
                      >
                        キャンセル
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <ChildAvatar name={profile.nickname || profile.name} url={urlOf(profile)} size={36} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold">
                        {profile.name}
                        {profile.nickname && <span className="ml-1.5 text-xs font-normal text-[var(--sub)]">({profile.nickname})</span>}
                      </p>
                      <p className="text-xs text-[var(--sub)]">
                        {profile.birth_date ? `いま${formatAge(profile.birth_date, today)}` : "誕生日は未設定"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => startEdit(profile)}
                      className="inline-flex min-h-11 min-w-11 flex-none items-center justify-center rounded-full px-3 text-xs text-[var(--sub)] underline underline-offset-2"
                    >
                      直す
                    </button>
                    {/* RLS 上、削除できるのは登録した人(created_by)だけ。 */}
                    {profile.created_by === currentUserId && (
                      <button
                        type="button"
                        onClick={() => setPendingDelete(profile)}
                        className="inline-flex min-h-11 min-w-11 flex-none items-center justify-center rounded-full px-3 text-xs text-[var(--danger)] underline underline-offset-2"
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
          <ChildPhotoField name={nameInput} choice={photoInput} onChange={setPhotoInput} />
          <input
            aria-label="追加するお子さまの名前"
            value={nameInput}
            onChange={(event) => setNameInput(event.target.value)}
            placeholder="お子さまの名前"
            maxLength={MAX_NAME_LENGTH}
            className="rounded-xl bg-[var(--surface-2)] px-4 py-3 text-base placeholder:text-[var(--sub)]"
          />
          <input
            aria-label="追加するお子さまのニックネーム(任意)"
            value={nicknameInput}
            onChange={(event) => setNicknameInput(event.target.value)}
            placeholder="ニックネーム(任意)"
            maxLength={MAX_NICKNAME_LENGTH}
            className="rounded-xl bg-[var(--surface-2)] px-4 py-3 text-base placeholder:text-[var(--sub)]"
          />
          {/* 名前・ニックネームの欄と同じく aria-label で名前を付ける(見出しは見た目だけ。編集中の欄の「誕生日」と区別するため)。 */}
          <div className="flex flex-col gap-1 text-[13px] font-bold">
            <span aria-hidden="true">
              誕生日<span className="ml-1.5 text-xs font-normal text-[var(--sub)]">{birthdayHint}</span>
            </span>
            <input
              aria-label="追加するお子さまの誕生日(任意)"
              type="date"
              value={birthDateInput}
              max={today}
              onChange={(event) => setBirthDateInput(event.target.value)}
              className="rounded-xl bg-[var(--surface-2)] px-4 py-3 text-base font-normal"
            />
          </div>
          <button
            type="button"
            onClick={() => void add()}
            disabled={adding || !nameInput.trim()}
            className="self-end rounded-full bg-[var(--accent-strong)] px-4 py-3 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-60"
          >
            {adding ? "追加中..." : "＋追加"}
          </button>
        </div>
      </section>

      <ConfirmDialog
        title="お子さまを削除しますか"
        tone="danger"
        open={pendingDelete !== null}
        message={`${pendingDelete?.name ?? ""}さんを削除しますか？ほかのノートからも削除されます。${deleteNote}`}
        confirmLabel="削除する"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
