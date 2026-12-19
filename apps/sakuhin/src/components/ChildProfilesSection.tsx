"use client";

import { useState } from "react";
import { ChildAvatar } from "@note/core/family/components/ChildAvatar";
import { ChildPhotoField, type ChildPhotoChoice } from "@note/core/family/components/ChildPhotoField";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { useChildAvatarUrls } from "@note/core/family/db/childAvatars";
import { MAX_NICKNAME_LENGTH, createChild, deleteChild } from "@note/core/family/db/children";
import { runAction } from "@note/core/family/group/runAction";
import { formatAge } from "@/lib/age";
import {
  MAX_MUSEUM_NAME_LENGTH,
  MAX_NAME_LENGTH,
  defaultMuseumName,
  museumNameOf,
  saveChildProfile,
  validateChildProfile,
  type ChildProfile,
  type ChildProfileInput,
} from "@/lib/db/childProfiles";
import { todayString } from "@/lib/today";
import { otherSharedNoteTitles } from "@note/core/platform/noteApps";

// お子さまを共通で使う、ほかのノートの名前(#534。noteApps から作る)。
const OTHER_NOTES = otherSharedNoteTitles("sakuhin", { short: true }).join("・");

// 「お子さま」の区画(SPEC §4)。名前・ニックネーム・顔写真・誕生日・館の名前を、家族の誰でも直せる(§11 D10)。
// 削除は登録した人だけ(RLS)。お子さまは、ほかのノートと共通(同じ children 表)。
// 館の名前があるので core の ChildProfilesSection は使わず自前で持つ。欄・ボタンの大きさ・削除の色は core とそろえる(#544)。
export function ChildProfilesSection({
  profiles,
  currentUserId,
  onChanged,
  onError,
}: {
  profiles: ChildProfile[];
  currentUserId: string;
  /** 追加・保存・削除のあとに呼ぶ(一覧を読み直す)。 */
  onChanged: () => Promise<void>;
  onError: (message: string | null) => void;
}) {
  const today = todayString();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ChildProfileInput>({ name: "", nickname: "", photo: undefined, birthDate: "", museumName: "" });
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
      museumName: profile.museum_name ?? "",
    });
  }

  async function save(profile: ChildProfile) {
    onError(null);
    setSaving(true);
    const result = await runAction(() => saveChildProfile(profile, form, today), "お子さまの保存に失敗しました", onError);
    if (result.ok) {
      await onChanged();
      setEditingId(null);
    }
    setSaving(false);
  }

  async function add() {
    onError(null);
    // 館の名前は、追加したあと「直す」から入れる(空なら「〇〇の美術館」)。
    const input: ChildProfileInput = { name: nameInput, nickname: nicknameInput, photo: photoInput, birthDate: birthDateInput, museumName: "" };
    // 誕生日などの誤りは、登録の前に伝える(#544)。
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
              await saveChildProfile(created, { ...input, name: created.name }, today);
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
        <p className="text-xs leading-relaxed text-[var(--sub)]">
          お子さまごとに美術館ができます。誕生日を入れると、作品を作ったときの年齢と学年(年中の部屋・1年生の部屋など)がわかります。
          お子さまは、ほかのノート({OTHER_NOTES})と共通です。
        </p>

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
                      誕生日<span className="text-xs font-normal text-[var(--sub)]">任意。年齢と学年の表示に使います</span>
                      <input
                        type="date"
                        value={form.birthDate}
                        max={today}
                        onChange={(event) => setForm({ ...form, birthDate: event.target.value })}
                        className="rounded-xl bg-[var(--surface-2)] px-3 py-2 text-base font-normal"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[13px] font-bold">
                      館の名前<span className="text-xs font-normal text-[var(--sub)]">任意。空なら「{defaultMuseumName(form.name.trim() || profile.name)}」</span>
                      <input
                        value={form.museumName}
                        onChange={(event) => setForm({ ...form, museumName: event.target.value })}
                        maxLength={MAX_MUSEUM_NAME_LENGTH}
                        placeholder={defaultMuseumName(form.name.trim() || profile.name)}
                        className="rounded-xl bg-[var(--surface-2)] px-3 py-2 text-base font-normal placeholder:text-[var(--sub)]"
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
                      <p className="truncate text-xs text-[var(--sub)]">{museumNameOf(profile)}</p>
                      <p className="text-xs text-[var(--sub)]">
                        {profile.birth_date ? `いま${formatAge(profile.birth_date, today)}` : "誕生日は未設定"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => startEdit(profile)}
                      className="flex-none rounded-full px-3 py-1 text-xs text-[var(--sub)] underline underline-offset-2"
                    >
                      直す
                    </button>
                    {/* RLS 上、削除できるのは登録した人(created_by)だけ。 */}
                    {profile.created_by === currentUserId && (
                      <button
                        type="button"
                        onClick={() => setPendingDelete(profile)}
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
          {/* 誕生日(任意)も、追加と同時に入れられる(#544。core の ChildProfilesSection と同じ形)。 */}
          <div className="flex flex-col gap-1 text-[13px] font-bold">
            <span aria-hidden="true">
              誕生日<span className="ml-1.5 text-xs font-normal text-[var(--sub)]">任意。年齢と学年の表示に使います</span>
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
        message={`${pendingDelete?.name ?? ""}さんを削除しますか？ほかのノートからも削除されます(記録は残りますが、お子さまの割り当ては外れます)。`}
        confirmLabel="削除する"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
