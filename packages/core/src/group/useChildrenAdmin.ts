"use client";

import { useCallback, useState } from "react";
import type { ChildPhotoChoice } from "../components/ChildPhotoField";
import { saveChildProfile } from "../db/childProfile";
import { createChild, deleteChild, getChildren } from "../db/children";
import type { Child } from "../types/group";
import { runAction } from "./runAction";

// 共有設定画面の「お子さま」まわりの状態と操作(#62)。
// 画面(page.tsx)は表示の組み立てだけを持ち、追加・改名・削除の手順はここに閉じる。
export interface ChildrenAdmin {
  children: Child[];
  nameInput: string;
  setNameInput: (value: string) => void;
  adding: boolean;
  /** 追加するお子さまのニックネーム・顔写真(どちらも任意)。 */
  nicknameInput: string;
  setNicknameInput: (value: string) => void;
  photoInput: ChildPhotoChoice;
  setPhotoInput: (value: ChildPhotoChoice) => void;
  /** 編集中の1件。null なら誰も編集していない。 */
  editingId: string | null;
  editingName: string;
  setEditingName: (value: string) => void;
  editingNickname: string;
  setEditingNickname: (value: string) => void;
  editingPhoto: ChildPhotoChoice;
  setEditingPhoto: (value: ChildPhotoChoice) => void;
  saving: boolean;
  /** 削除確認中の1件。null なら確認ダイアログは閉じている。 */
  pendingDelete: Child | null;
  reload: () => Promise<void>;
  add: () => Promise<void>;
  startEdit: (child: Child) => void;
  cancelEdit: () => void;
  saveName: (child: Child) => Promise<void>;
  requestDelete: (child: Child) => void;
  cancelDelete: () => void;
  confirmDelete: () => Promise<void>;
}

export function useChildrenAdmin(onError: (message: string | null) => void): ChildrenAdmin {
  const [children, setChildren] = useState<Child[]>([]);
  const [nameInput, setNameInput] = useState("");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [nicknameInput, setNicknameInput] = useState("");
  const [photoInput, setPhotoInput] = useState<ChildPhotoChoice>(undefined);
  const [editingNickname, setEditingNickname] = useState("");
  const [editingPhoto, setEditingPhoto] = useState<ChildPhotoChoice>(undefined);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Child | null>(null);

  const reload = useCallback(async () => {
    setChildren(await getChildren());
  }, []);

  async function add() {
    onError(null);
    setAdding(true);
    const created = await runAction(() => createChild(nameInput), "お子さまの追加に失敗しました", onError);
    if (created.ok) {
      let child = created.value;
      // ニックネーム・顔写真は、登録のあとに保存する。失敗しても、お子さまの登録は済んでいる(あとから直せる)。
      if (nicknameInput.trim() || photoInput instanceof File) {
        const profiled = await runAction(
          () => saveChildProfile(child, { name: child.name, nickname: nicknameInput, photo: photoInput }),
          "お子さまは登録しましたが、ニックネームか顔写真を保存できませんでした。「直す」からもう一度お試しください",
          onError
        );
        if (profiled.ok) child = profiled.value;
      }
      setChildren((prev) => [...prev, child]);
      setNameInput("");
      setNicknameInput("");
      setPhotoInput(undefined);
    }
    setAdding(false);
  }

  function startEdit(child: Child) {
    setEditingId(child.id);
    setEditingName(child.name);
    setEditingNickname(child.nickname ?? "");
    setEditingPhoto(undefined);
    onError(null);
  }

  async function saveName(child: Child) {
    onError(null);
    setSaving(true);
    const updated = await runAction(
      () => saveChildProfile(child, { name: editingName, nickname: editingNickname, photo: editingPhoto }),
      "お子さまの保存に失敗しました",
      onError
    );
    if (updated.ok) {
      setChildren((prev) => prev.map((c) => (c.id === child.id ? updated.value : c)));
      setEditingId(null);
    }
    setSaving(false);
  }

  async function confirmDelete() {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    onError(null);
    setSaving(true);
    const removed = await runAction(
      () => deleteChild(target.id),
      "お子さまの削除に失敗しました",
      onError
    );
    if (removed.ok) {
      setChildren((prev) => prev.filter((c) => c.id !== target.id));
      if (editingId === target.id) setEditingId(null);
    }
    setSaving(false);
  }

  return {
    children,
    nameInput,
    setNameInput,
    adding,
    editingId,
    editingName,
    setEditingName,
    editingNickname,
    setEditingNickname,
    editingPhoto,
    setEditingPhoto,
    nicknameInput,
    setNicknameInput,
    photoInput,
    setPhotoInput,
    saving,
    pendingDelete,
    reload,
    add,
    startEdit,
    cancelEdit: () => setEditingId(null),
    saveName,
    requestDelete: setPendingDelete,
    cancelDelete: () => setPendingDelete(null),
    confirmDelete,
  };
}
