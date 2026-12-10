"use client";

import { useCallback, useEffect, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { getGroupMembers } from "@note/core/family/db/groups";
import { useAuth } from "@/lib/auth/AuthProvider";
import { listComments, type DreamComment } from "@/lib/db/comments";
import { loadCached } from "@/lib/offlineCache";
import { assertOnline, useOffline } from "@/lib/offlineState";

export interface LoadedComments {
  comments: DreamComment[];
  /** 今の家族の利用者の id。読めなかったときは null(「元メンバー」とは言い切れない)。 */
  memberIds: ReadonlySet<string> | null;
}

async function fetchAll(itemId: string): Promise<LoadedComments> {
  assertOnline();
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

/** 端末の控えから、そのゆめのコメントを取り出す。控えが無ければ null。 */
async function fromCache(userId: string | null, itemId: string): Promise<LoadedComments | null> {
  const extras = userId ? await loadCached("extras", userId).catch(() => null) : null;
  if (!extras) return null;
  return { comments: extras.comments.filter((c) => c.itemId === itemId), memberIds: extras.memberIds ? new Set(extras.memberIds) : null };
}

/**
 * そのゆめのコメントと、今の家族の利用者(作者の表示に使う)。読み込み中は comments が null。itemId が空なら読まない。
 * reload で読み直す(読み直している間も、前の内容を出したままにする)。
 * 読めなかったときは、端末の控えを出す(読むだけ。SPEC §9.3)。
 */
export function useDreamComments(itemId: string) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  // 通信が戻って控えの表示が終わったら、読み直す(下の effect の依存に入れる)。
  const offline = useOffline();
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
      .catch(async (e: unknown) => {
        console.error(e);
        reportHandledError("list/yume-comments", e);
        const cached = await fromCache(userId, itemId);
        if (cached) {
          if (active) setState({ itemId, loaded: cached, error: null });
          return;
        }
        if (active) setState({ itemId, loaded: { comments: [], memberIds: null }, error: describeErrorForUser(e, "コメントの読み込みに失敗しました") });
      });
    return () => {
      active = false;
    };
  }, [itemId, userId, offline]);

  /** 読み直す。失敗したときは、前の内容を残して error を出す。 */
  const reload = useCallback(async () => {
    try {
      const loaded = await fetchAll(itemId);
      setState({ itemId, loaded, error: null });
    } catch (e) {
      console.error(e);
      reportHandledError("list/yume-comments", e);
      const cached = await fromCache(userId, itemId);
      if (cached) {
        setState({ itemId, loaded: cached, error: null });
        return;
      }
      setState((prev) => ({ ...prev, itemId, error: describeErrorForUser(e, "コメントの読み込みに失敗しました") }));
    }
  }, [itemId, userId]);

  const current = state.itemId === itemId;
  return { loaded: current ? state.loaded : null, error: current ? state.error : null, reload };
}
