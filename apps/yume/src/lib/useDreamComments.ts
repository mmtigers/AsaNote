"use client";

import { useCallback, useEffect, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { getGroupMembers } from "@note/core/family/db/groups";
import { listComments, type DreamComment } from "@/lib/db/comments";

export interface LoadedComments {
  comments: DreamComment[];
  /** 今の家族の利用者の id。読めなかったときは null(「元メンバー」とは言い切れない)。 */
  memberIds: ReadonlySet<string> | null;
}

async function fetchAll(itemId: string): Promise<LoadedComments> {
  const [comments, memberIds] = await Promise.all([
    listComments(itemId),
    getGroupMembers().then(
      (members) => new Set(members.map((m) => m.user_id)) as ReadonlySet<string>,
      (e: unknown) => {
        // 作者の表示が「家族」になるだけなので、コメント自体は出す。
        console.error(e);
        reportHandledError("list/yume-group-members", e);
        return null;
      },
    ),
  ]);
  return { comments, memberIds };
}

/**
 * そのゆめのコメントと、今の家族の利用者(作者の表示に使う)。読み込み中は comments が null。itemId が空なら読まない。
 * reload で読み直す(読み直している間も、前の内容を出したままにする)。
 */
export function useDreamComments(itemId: string) {
  const [state, setState] = useState<{ itemId: string; loaded: LoadedComments | null; error: string | null }>({
    itemId: "",
    loaded: null,
    error: null,
  });

  useEffect(() => {
    if (!itemId) return;
    let active = true;
    fetchAll(itemId)
      .then((loaded) => {
        if (active) setState({ itemId, loaded, error: null });
      })
      .catch((e: unknown) => {
        console.error(e);
        reportHandledError("list/yume-comments", e);
        if (active) setState({ itemId, loaded: { comments: [], memberIds: null }, error: describeErrorForUser(e, "コメントの読み込みに失敗しました") });
      });
    return () => {
      active = false;
    };
  }, [itemId]);

  /** 読み直す。失敗したときは、前の内容を残して error を出す。 */
  const reload = useCallback(async () => {
    try {
      const loaded = await fetchAll(itemId);
      setState({ itemId, loaded, error: null });
    } catch (e) {
      console.error(e);
      reportHandledError("list/yume-comments", e);
      setState((prev) => ({ ...prev, itemId, error: describeErrorForUser(e, "コメントの読み込みに失敗しました") }));
    }
  }, [itemId]);

  const current = state.itemId === itemId;
  return { loaded: current ? state.loaded : null, error: current ? state.error : null, reload };
}
