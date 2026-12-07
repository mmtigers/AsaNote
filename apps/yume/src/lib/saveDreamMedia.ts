"use client";

import { reportHandledError } from "@note/core/platform/clientErrors";
import { addLink, addPhoto, deleteLink, deletePhoto, type DreamLink, type DreamPhoto, type LinkInput } from "@/lib/db/media";
import type { ResizedImage } from "@/lib/image/resize";

// 足す・直す画面の「保存」で、写真とリンクの変化をまとめて反映する(docs/SPEC.md §8。§11 Y34)。
// ゆめの文字を保存できたあとに呼ぶ。一部が失敗しても、ゆめは残したまま、失敗した数を返して知らせる(Y37)。

/** 画面で入力中のリンク。id があるものは、保存済みのリンク。 */
export interface LinkDraft {
  id?: string;
  /** まだ保存していない行の、画面の中だけの見分け。 */
  localKey?: string;
  url: string;
  title: string;
}

/** 入力の途中で、まだ何も書いていない行か。 */
export function isBlankLink(link: Pick<LinkDraft, "url" | "title">): boolean {
  return !link.url.trim() && !link.title.trim();
}

/**
 * 保存済みのリンクと、画面のリンクを比べる。リンクの行は直せないので、変わったものは「消して、足す」。
 * 空の行は無視する。
 */
export function diffLinks(original: readonly DreamLink[], drafts: readonly LinkDraft[]): { removeIds: string[]; add: LinkInput[] } {
  const kept = new Set<string>();
  const add: LinkInput[] = [];
  for (const d of drafts) {
    if (isBlankLink(d)) continue;
    const before = d.id ? original.find((o) => o.id === d.id) : undefined;
    if (before && before.url === d.url.trim() && (before.title ?? "") === d.title.trim()) kept.add(before.id);
    else add.push({ url: d.url, title: d.title });
  }
  return { removeIds: original.filter((o) => !kept.has(o.id)).map((o) => o.id), add };
}

export interface MediaChanges {
  removePhotos: Pick<DreamPhoto, "id" | "path">[];
  addPhotos: ResizedImage[];
  /** 足す写真が、叶ったときの感想の写真か(叶った画面。§7.1)。 */
  photosForFulfilled?: boolean;
  removeLinkIds: string[];
  addLinks: LinkInput[];
}

export interface MediaResult {
  /** 送れなかった・消せなかった写真の数。 */
  photoFailed: number;
  /** 保存できなかった・消せなかったリンクの数。 */
  linkFailed: number;
}

export function hasMediaChanges(changes: MediaChanges): boolean {
  return changes.removePhotos.length + changes.addPhotos.length + changes.removeLinkIds.length + changes.addLinks.length > 0;
}

/**
 * 写真とリンクの変化を反映する。上限(5枚・5件)を超えないよう、消すほうを先に行う。
 * 1つずつ送り、失敗しても残りは続ける。
 */
export async function saveDreamMedia(userId: string, itemId: string, changes: MediaChanges): Promise<MediaResult> {
  let photoFailed = 0;
  let linkFailed = 0;
  const attempt = async (where: string, run: () => Promise<void>): Promise<boolean> => {
    try {
      await run();
      return true;
    } catch (e) {
      console.error(e);
      reportHandledError(where, e);
      return false;
    }
  };
  for (const photo of changes.removePhotos) {
    if (!(await attempt("save/yume-photo-delete", () => deletePhoto(photo)))) photoFailed++;
  }
  for (const id of changes.removeLinkIds) {
    if (!(await attempt("save/yume-link-delete", () => deleteLink(id)))) linkFailed++;
  }
  for (const link of changes.addLinks) {
    if (!(await attempt("save/yume-link-add", () => addLink(itemId, link)))) linkFailed++;
  }
  for (const image of changes.addPhotos) {
    if (!(await attempt("save/yume-photo-add", () => addPhoto(userId, itemId, image, changes.photosForFulfilled ?? false)))) photoFailed++;
  }
  return { photoFailed, linkFailed };
}

/** どの画面で保存したか。直す場所の案内が変わる。 */
export type MediaSavedFrom = "dream" | "fulfill";

/** 一部が失敗したときに、詳細の画面に出す文(Y37)。どちらも 0 なら null。 */
export function mediaFailureMessage(result: MediaResult, from: MediaSavedFrom = "dream"): string | null {
  const parts: string[] = [];
  if (result.photoFailed > 0) parts.push(`写真${result.photoFailed}枚`);
  if (result.linkFailed > 0) parts.push(`リンク${result.linkFailed}件`);
  if (parts.length === 0) return null;
  if (from === "fulfill") return `叶ったことは保存しましたが、${parts.join("と")}を保存できませんでした。「感想を直す」から、もう一度足してください。`;
  return `ゆめは保存しましたが、${parts.join("と")}を保存できませんでした。「直す」から、もう一度足してください。`;
}

/** 保存したあとに開く詳細の URL。写真・リンクの一部を保存できなかったときは、その数を付ける(§11 Y37)。 */
export function detailHref(id: string, result: MediaResult | null, from: MediaSavedFrom = "dream"): string {
  const params = new URLSearchParams({ id });
  if (result && result.photoFailed > 0) params.set("photoFailed", String(result.photoFailed));
  if (result && result.linkFailed > 0) params.set("linkFailed", String(result.linkFailed));
  if (from === "fulfill" && result && result.photoFailed + result.linkFailed > 0) params.set("from", "fulfill");
  return `/item?${params.toString()}`;
}
