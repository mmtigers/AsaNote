"use client";

import type { ChildPhotoChoice } from "../components/ChildPhotoField";
import type { Child } from "../types/group";
import { makeAvatarBlob, removeChildAvatarFile, uploadChildAvatar } from "./childAvatars";
import { updateChild } from "./children";

export interface ChildProfileInput {
  name: string;
  nickname: string;
  /** undefined は変えない、null は写真を外す、File はその写真にする。 */
  photo: ChildPhotoChoice;
}

/**
 * 名前・ニックネーム・顔写真を保存する(家族の誰でも直せる。children の更新の RLS)。
 * 写真は、端末で正方形にしてから先に送り、行を更新できたら、前の写真を片付ける。行を更新できなかったら、送った写真を消す。
 */
export async function saveChildProfile(child: Pick<Child, "id" | "avatar_path">, input: ChildProfileInput): Promise<Child> {
  let avatarPath: string | null | undefined;
  let uploaded: string | null = null;
  if (input.photo instanceof File) {
    uploaded = await uploadChildAvatar(child.id, await makeAvatarBlob(input.photo));
    avatarPath = uploaded;
  } else if (input.photo === null) {
    avatarPath = null;
  }
  try {
    const updated = await updateChild(child.id, input.name, { nickname: input.nickname, avatarPath });
    if (avatarPath !== undefined && child.avatar_path && child.avatar_path !== avatarPath) await removeChildAvatarFile(child.avatar_path);
    return updated;
  } catch (error) {
    if (uploaded) await removeChildAvatarFile(uploaded);
    throw error;
  }
}
